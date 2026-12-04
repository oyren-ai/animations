/**
 * Soundtrack of the ring battle, made by the run, by version 3's rule (src/ring-escape-3/mix.ts):
 * - the supplied music, levelled as in version 2, at about 20 % while no ball escapes; at every escape (by any
 *   ball) it reaches full volume within 12 ms and eases back over 0.6 s. Once the last ring has broken no ball is
 *   inside anything, so the music plays at full volume to the end of the last chord;
 * - a soft tap for every bounce, a quiet chime for escapes (a clear one when a ball starts a burst, a soft shimmer
 *   inside it), a low soft knock when two balls hit each other (noticeableClashes) and a small bell when the lead changes, all on the major
 *   pentatonic of the track's key so they sit inside the music;
 * - one look-ahead limiter on the final mix (peaks at -1.5 dBFS).
 */
import { addChime, addTap, levelMusic, limitPeaks, MIX_CEILING_DB, MUSIC_LEVEL, SR, type Stereo } from "../ring-escape-2/audio.ts";
import { bounceMidiIn, CHIME_MIN_GAP, chimeMidiIn, loudnessOf, musicGain, pentaMidiIn, type Envelope, type MixResult } from "../ring-escape-3/mix.ts";
import type { Pcm } from "../ring-escape-3/pcm.ts";
import { encodeStereoPcm16WavBytes } from "../shared/wav.ts";
import { burstsOf, leadChangesOf } from "./score.ts";
import { noticeableClashes, type BattleTrace } from "./sim.ts";

export { SR };

const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const clampPan = (v: number) => Math.max(-0.6, Math.min(0.6, v));

/** Tap level for a bounce (three balls bounce three times as often as one, so a little softer than version 3). */
export const TAP_AMP = { wall: 0.04, edge: 0.05 } as const;
/** Two lead-change bells come at least this far apart (s). */
export const BELL_MIN_GAP = 0.35;

export function addBattleSounds(buf: Stereo, trace: BattleTrace, sceneSec: number, basePc: number): void {
  for (const b of trace.bounces) {
    if (b.t >= sceneSec) break;
    addTap(buf, b.t, midiHz(bounceMidiIn(b.x, b.y, b.kind, basePc)), TAP_AMP[b.kind], clampPan(b.x / 300));
  }
  for (const c of noticeableClashes(trace.clashes)) {
    if (c.t >= sceneSec) break;
    addTap(buf, c.t, midiHz(pentaMidiIn(-5, basePc)), 0.07 * Math.min(1, c.speed / 1200), clampPan(c.x / 300));
  }
  const scene = trace.escapes.filter((e) => e.t < sceneSec);
  let ei = 0;
  for (const burst of burstsOf(scene, 0.3)) {
    let lastChime = -Infinity;
    let s = 0;
    for (let i = 0; i < burst.count; i++, ei++) {
      const e = scene[ei];
      if (e.t - lastChime < CHIME_MIN_GAP) continue;
      lastChime = e.t;
      addChime(buf, e.t, midiHz(chimeMidiIn(s + burst.ball, basePc)), s === 0 ? 0.055 : 0.026, clampPan(Math.cos(e.angle) * 0.6));
      s++;
    }
  }
  let lastBell = -Infinity;
  for (const lc of leadChangesOf(scene, trace.params.balls)) {
    if (lc.t - lastBell < BELL_MIN_GAP) continue;
    lastBell = lc.t;
    addChime(buf, lc.t, midiHz(pentaMidiIn(10, basePc)), 0.05, 0);
    addChime(buf, lc.t + 0.09, midiHz(pentaMidiIn(12, basePc)), 0.045, 0);
  }
}

/**
 * The mixed soundtrack: `music` is the excerpt (48 kHz), `sceneSec` how long the scene runs (the excerpt plays to
 * its end there), `totalSec` the clip with its end card (silence after the scene).
 */
export function mixBattle(trace: BattleTrace, music: Pcm | null, sceneSec: number, totalSec: number, env: Envelope, basePc: number): MixResult {
  if (music && music.sampleRate !== SR) throw new Error(`music must be ${SR} Hz (got ${music.sampleRate})`);
  const n = Math.round(totalSec * SR);
  const nScene = Math.min(n, Math.round(sceneSec * SR));
  const scene = trace.escapes.filter((e) => e.t <= sceneSec);
  const times = scene.map((e) => e.t);
  const freeFrom = scene.length >= trace.params.nRings ? times[times.length - 1] : null;
  const mus: Stereo = { left: new Float32Array(n), right: new Float32Array(n) };
  if (music) {
    const lev = levelMusic(music, nScene, MUSIC_LEVEL);
    const fade = Math.round(0.3 * SR);
    for (let i = 0; i < nScene; i++) {
      const k = i >= nScene - fade ? (nScene - i) / fade : 1;
      mus.left[i] = lev.left[i] * k;
      mus.right[i] = lev.right[i] * k;
    }
  }
  const sfx: Stereo = { left: new Float32Array(n), right: new Float32Array(n) };
  addBattleSounds(sfx, trace, sceneSec, basePc);
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const gain = new Float32Array(n);
  const quiet = new Uint8Array(n);
  const full = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const g = music ? musicGain(times, i / SR, env, freeFrom) : 0;
    gain[i] = g;
    left[i] = mus.left[i] * g + sfx.left[i];
    right[i] = mus.right[i] * g + sfx.right[i];
    if (i < nScene) {
      if (g <= env.quietGain + 1e-6) quiet[i] = 1;
      else if (g >= 0.99) full[i] = 1;
    }
  }
  const maxLimitDb = limitPeaks({ left, right }, MIX_CEILING_DB);
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  return {
    wav: encodeStereoPcm16WavBytes(left, right, SR),
    left,
    right,
    gain,
    peakDb: 20 * Math.log10(peak || 1e-9),
    maxLimitDb,
    loudness: loudnessOf(left, right),
    quietLufs: loudnessOf(left, right, quiet),
    fullLufs: loudnessOf(left, right, full),
    musicQuietLufs: loudnessOf(mus.left, mus.right, quiet),
    musicFullLufs: loudnessOf(mus.left, mus.right, full),
  };
}
