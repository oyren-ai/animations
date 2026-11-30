import { addBellPing, finalizeCodeReelWav, type StereoCanvas } from "../code-reels/audio.ts";
import type { CodeReelAudioResult } from "../code-reels/types.ts";
import { INTRO_FRAMES, MAX_TONES_PER_PANEL_FRAME, RANK_FRAMES, SORT_FPS, type SortRaceTrace } from "./sim.ts";

/**
 * Sound for SortRace, all driven by the recorded run:
 * - every swap/write makes a short tone whose pitch comes from the strip's value (a 3-octave major
 *   pentatonic ladder, so dense passages stay consonant); at most MAX_TONES_PER_PANEL_FRAME per panel per
 *   frame, evenly sampled from that frame's real swaps;
 * - a panel finishing plays an ascending sweep over its now-sorted strips plus a bell (higher for better places);
 * - the opening plays the first strips of the shuffled order; ranking rows land with a ping each.
 */

export const SORT_SR = 48000;
const PENTATONIC = [0, 2, 4, 7, 9] as const;
const BASE_HZ = 220; // A3
const LADDER_STEPS = 16; // 3 octaves + 1 of pentatonic notes

const COL_PAN = [-0.6, 0, 0.6] as const;

export function stripFrequency(value: number, n: number): number {
  const step = Math.min(LADDER_STEPS - 1, Math.floor((value / n) * LADDER_STEPS));
  const octave = Math.floor(step / PENTATONIC.length);
  const semis = 12 * octave + PENTATONIC[step % PENTATONIC.length];
  return BASE_HZ * 2 ** (semis / 12);
}

function createCanvas(totalFrames: number): StereoCanvas {
  const totalSamples = Math.round((totalFrames * SORT_SR) / SORT_FPS);
  return { left: new Float32Array(totalSamples), right: new Float32Array(totalSamples), sampleRate: SORT_SR, totalSamples };
}

/** Short clean pluck: sine + a little 2nd harmonic for the bottom row, fast exponential decay. */
function addPluck(buf: StereoCanvas, timeSec: number, freq: number, amp: number, pan: number, bright: boolean): void {
  const sr = buf.sampleRate;
  const start = Math.round(timeSec * sr);
  const count = Math.round(0.16 * sr);
  const angle = (Math.max(-1, Math.min(1, pan)) + 1) * Math.PI * 0.25;
  const gL = Math.cos(angle);
  const gR = Math.sin(angle);
  const w = (2 * Math.PI * freq) / sr;
  const h2 = bright ? 0.35 : 0.12;
  const att = Math.round(0.002 * sr);
  for (let i = 0; i < count; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= buf.totalSamples) continue;
    const env = (i < att ? i / att : 1) * Math.exp(-i / (0.045 * sr));
    const s = (Math.sin(w * i) + h2 * Math.sin(2 * w * i)) * amp * env;
    buf.left[idx] += s * gL;
    buf.right[idx] += s * gR;
  }
}

export function synthesizeSortRaceAudio(trace: SortRaceTrace): CodeReelAudioResult {
  const buf = createCanvas(trace.totalFrames);
  const n = trace.n;

  // Opening: the first 12 strips of the shuffle, as a soft rising-falling riffle over the first second.
  for (let k = 0; k < 12; k++) {
    addPluck(buf, 0.05 + k * 0.07, stripFrequency(trace.shuffled[k], n), 0.11, -0.5 + k / 11, false);
  }
  // Start of the race
  addBellPing(buf, INTRO_FRAMES / SORT_FPS, 440, 0.16, 0, 0.22);
  addBellPing(buf, INTRO_FRAMES / SORT_FPS + 0.06, 659.26, 0.12, 0, 0.22);

  trace.panels.forEach((panel, p) => {
    const pan = COL_PAN[p % 3];
    const bright = p >= 3;
    for (let f = INTRO_FRAMES; f < trace.simFrames; f++) {
      let count = 0;
      for (let t = 0; t < MAX_TONES_PER_PANEL_FRAME; t++) if (panel.tones[f * MAX_TONES_PER_PANEL_FRAME + t] >= 0) count++;
      for (let t = 0; t < count; t++) {
        const v = panel.tones[f * MAX_TONES_PER_PANEL_FRAME + t];
        addPluck(buf, (f + (t + 0.5) / count) / SORT_FPS, stripFrequency(v, n), 0.07, pan, bright);
      }
    }
    // Finish: sweep up the sorted strips (every 10th strip) and a bell for the place.
    const t0 = (panel.finishFrame + 1) / SORT_FPS;
    for (let k = 0; k < 15; k++) {
      addPluck(buf, t0 + k * 0.026, stripFrequency(k * 10, n), 0.1, pan, true);
    }
    const bellHz = [1046.5, 880, 783.99, 659.26, 587.33, 523.25][panel.rank - 1] ?? 523.25;
    addBellPing(buf, t0 + 0.4, bellHz, 0.2, pan, 0.4);
  });

  // Sped-up segment starts: a quick rising glide of plucks.
  if (trace.liveEnd < trace.allDone) {
    for (let k = 0; k < 8; k++) addPluck(buf, trace.liveEnd / SORT_FPS + k * 0.03, BASE_HZ * 2 ** (k / 4), 0.08, 0, true);
  }

  // Ranking card rows, then a resolving chord.
  trace.ranking.forEach((_, i) => {
    const t = (trace.rankStart + 12 + i * 10) / SORT_FPS;
    addBellPing(buf, t, [880, 783.99, 659.26, 587.33, 523.25, 440][i], 0.13, 0, 0.18);
  });
  const chordT = (trace.rankStart + 12 + trace.ranking.length * 10 + 16) / SORT_FPS;
  if (chordT < (trace.rankStart + RANK_FRAMES) / SORT_FPS) {
    for (const [k, hz] of [440, 554.37, 659.26, 880].entries()) addBellPing(buf, chordT + k * 0.05, hz, 0.12, -0.3 + k * 0.2, 0.7);
  }

  return finalizeCodeReelWav(buf);
}
