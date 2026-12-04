import { addBellPing, finalizeCodeReelWav, type StereoCanvas } from "../code-reels/audio.ts";
import type { CodeReelAudioResult } from "../code-reels/types.ts";
import {
  BIRTHDAY_FPS,
  CARD_START_FRAME,
  DAYS_IN_YEAR,
  FAST_END_FRAME,
  FAST_FRAMES_PER_ROOM,
  FAST_ROOMS_COUNT,
  HYPER_END_FRAME,
  RAPID_END_FRAME,
  ROOM1_MATCH_FRAME,
  SLOW_END_FRAME,
  TURBO_END_FRAME,
  completedRoomsAtFrame,
  type BirthdayTrace,
} from "./sim.ts";

/**
 * Purely procedural 48 kHz stereo audio for BirthdayParadox10000.
 * Every tone is driven by real simulation events: Room #1 people entering along the
 * 365-day Jan-Dec stereo calendar, near-miss shimmer, match celebration chord,
 * speed-tier flourishes, rhythmic histogram raindrops pitched by room size, milestones,
 * and a warm resolving chord for "just 23 people. most guess 183."
 */
export const BIRTHDAY_SR = 48000;

// Joyful consonant G-major pentatonic palette
const UPPER_LIME_NOTES = [392.0, 440.0, 493.88, 587.33, 659.26, 783.99, 880.0, 987.77] as const; // G4..B5
const MID_CYAN_NOTES = [246.94, 293.66, 329.63, 392.0, 440.0] as const; // B3..A4

function createBirthdayCanvas(totalFrames: number): StereoCanvas {
  const totalSamples = Math.round((totalFrames * BIRTHDAY_SR) / BIRTHDAY_FPS);
  return {
    left: new Float32Array(totalSamples),
    right: new Float32Array(totalSamples),
    sampleRate: BIRTHDAY_SR,
    totalSamples,
  };
}

function panGains(pan: number): [number, number] {
  const clamped = Math.max(-1, Math.min(1, pan));
  const angle = (clamped + 1) * Math.PI * 0.25;
  return [Math.cos(angle), Math.sin(angle)];
}

/** Map a 0..364 calendar day cleanly to stereo pan [-0.72, +0.72] (Jan left -> Dec right). */
function dayToPan(day: number): number {
  return (day / (DAYS_IN_YEAR - 1)) * 1.44 - 0.72;
}

/** Warm acoustic kalimba / marimba pluck with rounded wooden attack and clean harmonic tail. */
function addKalimbaPluck(
  buf: StereoCanvas,
  timeSec: number,
  freqHz: number,
  amp: number,
  pan = 0,
  decaySec = 0.2,
): void {
  const sr = buf.sampleRate;
  const start = Math.round(timeSec * sr);
  const count = Math.round(Math.min(decaySec * 4.5, 1.0) * sr);
  if (start >= buf.totalSamples || count <= 0) return;
  const [gL, gR] = panGains(pan);
  const w = (2 * Math.PI * freqHz) / sr;
  const att = Math.max(1, Math.round(0.0035 * sr));

  for (let i = 0; i < count; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= buf.totalSamples) continue;
    const t = i / sr;
    const env = (i < att ? i / att : 1) * Math.exp(-t / decaySec);
    const sig =
      (Math.sin(w * i) +
        0.22 * Math.sin(2 * w * i) * Math.exp(-t * 20) +
        0.06 * Math.sin(3 * w * i) * Math.exp(-t * 48)) *
      amp *
      env;
    buf.left[idx] += sig * gL;
    buf.right[idx] += sig * gR;
  }
}

/** Soft cushioned low-end warmth pulse for histogram drops and hyper momentum. */
function addWarmPulse(
  buf: StereoCanvas,
  timeSec: number,
  freqHz: number,
  amp: number,
  decaySec = 0.28,
): void {
  const sr = buf.sampleRate;
  const start = Math.round(timeSec * sr);
  const count = Math.round(Math.min(decaySec * 4, 1.1) * sr);
  if (start >= buf.totalSamples || count <= 0) return;
  const w = (2 * Math.PI * freqHz) / sr;
  const att = Math.max(1, Math.round(0.01 * sr));

  for (let i = 0; i < count; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= buf.totalSamples) continue;
    const t = i / sr;
    const env = (i < att ? i / att : 1) * Math.exp(-t / decaySec);
    const sig = (Math.sin(w * i) + 0.18 * Math.sin(2 * w * i) * Math.exp(-t * 14)) * amp * env;
    buf.left[idx] += sig * 0.707;
    buf.right[idx] += sig * 0.707;
  }
}

/** Gentle sustained harmonic pad swell for the final reveal and closing hold. */
function addWarmPadChord(
  buf: StereoCanvas,
  timeSec: number,
  freqs: readonly number[],
  amp: number,
  durationSec: number,
): void {
  const sr = buf.sampleRate;
  const start = Math.round(timeSec * sr);
  const count = Math.round(durationSec * sr);
  if (start >= buf.totalSamples || count <= 0) return;
  const fadeIn = Math.max(1, Math.round(0.35 * sr));
  const fadeOut = Math.max(1, Math.round(1.2 * sr));

  for (let n = 0; n < freqs.length; n++) {
    const f = freqs[n];
    const pan = freqs.length > 1 ? -0.45 + (0.9 * n) / (freqs.length - 1) : 0;
    const [gL, gR] = panGains(pan);
    const w = (2 * Math.PI * f) / sr;
    const voiceAmp = amp / Math.sqrt(freqs.length);

    for (let i = 0; i < count; i++) {
      const idx = start + i;
      if (idx < 0 || idx >= buf.totalSamples) continue;
      let env = 1;
      if (i < fadeIn) env = 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeIn);
      else if (i > count - fadeOut) env = 0.5 - 0.5 * Math.cos((Math.PI * (count - i)) / fadeOut);
      const sig = (Math.sin(w * i) + 0.12 * Math.sin(2 * w * i)) * voiceAmp * env;
      buf.left[idx] += sig * gL;
      buf.right[idx] += sig * gR;
    }
  }
}

/** Uplifting 4-note ascending pentatonic ripple on speed-tier transitions. */
function addGearFlourish(buf: StereoCanvas, frame: number, tierIndex: number): void {
  const t0 = frame / BIRTHDAY_FPS;
  const mult = [1.0, 1.122, 1.26, 1.498][tierIndex % 4];
  const notes = [392.0, 493.88, 587.33, 783.99];
  for (let i = 0; i < notes.length; i++) {
    addKalimbaPluck(buf, t0 + i * 0.042, notes[i] * mult, 0.14, -0.4 + i * 0.27, 0.2);
  }
}

export function synthesizeBirthdayAudio(trace: BirthdayTrace): CodeReelAudioResult {
  const buf = createBirthdayCanvas(trace.totalFrames);

  // 1. Intro: gentle 3-note welcome shimmer as Room #1 prepares
  addKalimbaPluck(buf, 0.08, 392.0, 0.15, -0.45, 0.28);
  addKalimbaPluck(buf, 0.26, 493.88, 0.15, 0.0, 0.28);
  addKalimbaPluck(buf, 0.44, 587.33, 0.16, 0.45, 0.34);

  // 2. Room #1 one-by-one arrivals (each person plays a calendar-panned kalimba note)
  const arrivals = trace.room1Arrivals;
  for (let i = 0; i < arrivals.length - 1; i++) {
    const arr = arrivals[i];
    const tSec = arr.startFrame / BIRTHDAY_FPS;
    const pan = dayToPan(arr.day);
    const noteIdx = Math.min(
      UPPER_LIME_NOTES.length - 1,
      Math.floor((arr.day / DAYS_IN_YEAR) * UPPER_LIME_NOTES.length),
    );
    const freq = UPPER_LIME_NOTES[noteIdx];
    // Slight warmth + gentle energy build as the room fills
    const amp = 0.17 + 0.04 * (i / Math.max(1, arrivals.length));
    addKalimbaPluck(buf, tSec, freq, amp, pan, 0.24);
    addWarmPulse(buf, tSec, 196.0, 0.05, 0.1);

    // Playful near-miss shimmer when a person lands 1 day from an existing birthday
    if (arr.nearMissOf >= 0) {
      addBellPing(buf, tSec + 0.06, 739.99, 0.11, pan, 0.22); // F#5 intrigue glint
      addBellPing(buf, tSec + 0.14, 783.99, 0.12, pan, 0.28); // G5 resolve
    }
  }

  // 3. Room #1 Match celebration (#16 matches #6 on Apr 22!)
  const matchSec = ROOM1_MATCH_FRAME / BIRTHDAY_FPS;
  const matchPan = dayToPan(trace.matchDay[0]);
  const matchChord = [392.0, 493.88, 587.33, 739.99, 880.0, 1174.66]; // Gmaj9 bloom
  for (let k = 0; k < matchChord.length; k++) {
    const spreadPan = matchPan * 0.4 + (-0.55 + (1.1 * k) / (matchChord.length - 1)) * 0.6;
    addBellPing(buf, matchSec + k * 0.045, matchChord[k], 0.14, spreadPan, 0.62);
  }
  addWarmPulse(buf, matchSec, 98.0, 0.18, 0.55); // G2 cushion as bar 16 drops into histogram
  addWarmPadChord(buf, matchSec + 0.12, [196.0, 293.66, 392.0, 493.88], 0.12, 3.35);

  // 4. Fast Bridge (Rooms 2..15, 7 frames each = ~4 rooms/s)
  addGearFlourish(buf, SLOW_END_FRAME, 0);
  for (let step = 0; step < FAST_ROOMS_COUNT; step++) {
    const rIdx = 1 + step;
    if (rIdx >= trace.totalRooms) break;
    const f = SLOW_END_FRAME + step * FAST_FRAMES_PER_ROOM;
    const tSec = f / BIRTHDAY_FPS;
    const n = trace.roomSizes[rIdx];
    const pan = dayToPan(trace.matchDay[rIdx]);
    const isLe23 = n <= 23;
    const freq = isLe23
      ? UPPER_LIME_NOTES[(23 - Math.min(23, n)) % UPPER_LIME_NOTES.length]
      : MID_CYAN_NOTES[Math.min(MID_CYAN_NOTES.length - 1, Math.floor((n - 24) / 8))];
    addKalimbaPluck(buf, tSec, freq, 0.15, pan, 0.18);
    if (isLe23) {
      addBellPing(buf, tSec + 0.03, freq * 1.5, 0.075, pan, 0.16);
    }
  }

  // 5. Rapid (Rooms 16..100, 30 rooms/s) — musical kalimba raindrops every 2 frames
  addGearFlourish(buf, FAST_END_FRAME, 1);
  for (let f = FAST_END_FRAME; f < RAPID_END_FRAME; f += 2) {
    const done = completedRoomsAtFrame(trace, f);
    const rIdx = Math.max(0, done - 1);
    const n = trace.roomSizes[rIdx];
    const pan = dayToPan(trace.matchDay[rIdx]);
    const tSec = f / BIRTHDAY_FPS;
    const isLe23 = n <= 23;
    const pool = isLe23 ? UPPER_LIME_NOTES : MID_CYAN_NOTES;
    const freq = pool[rIdx % pool.length];
    addKalimbaPluck(buf, tSec, freq, 0.11, pan, 0.12);
    if ((f - FAST_END_FRAME) % 12 === 0) {
      addWarmPulse(buf, tSec, 146.83, 0.08, 0.18); // D3 gentle pulse
    }
  }
  // Exact 100 rooms milestone chime
  addBellPing(buf, (RAPID_END_FRAME - 1) / BIRTHDAY_FPS, 783.99, 0.14, 0, 0.45);

  // 6. Turbo (Rooms 101..1,000, 300 rooms/s) — brighter cascading rain + steady pulse
  addGearFlourish(buf, RAPID_END_FRAME, 2);
  for (let f = RAPID_END_FRAME; f < TURBO_END_FRAME; f += 2) {
    const done = completedRoomsAtFrame(trace, f);
    const rIdx = Math.max(0, done - 1);
    const n = trace.roomSizes[rIdx];
    const pan = dayToPan(trace.matchDay[rIdx]);
    const tSec = f / BIRTHDAY_FPS;
    const isLe23 = n <= 23;
    const freq = isLe23
      ? UPPER_LIME_NOTES[(f + rIdx) % UPPER_LIME_NOTES.length]
      : MID_CYAN_NOTES[(f + rIdx) % MID_CYAN_NOTES.length];
    addKalimbaPluck(buf, tSec, freq, 0.1, pan * 0.85, 0.1);
    if ((f - RAPID_END_FRAME) % 10 === 0) {
      addWarmPulse(buf, tSec, 196.0, 0.1, 0.16); // G3 drive
    }
  }
  // Exact 1,000 rooms milestone chime
  addBellPing(buf, (TURBO_END_FRAME - 1) / BIRTHDAY_FPS, 880.0, 0.16, -0.25, 0.52);
  addBellPing(buf, (TURBO_END_FRAME - 1) / BIRTHDAY_FPS + 0.05, 1174.66, 0.14, 0.25, 0.56);

  // 7. Hyper (Rooms 1,001..10,000, 1,800 rooms/s) — smooth uplifting shimmer towards 10,000 lock
  addGearFlourish(buf, TURBO_END_FRAME, 3);
  let hit5k = false;
  for (let f = TURBO_END_FRAME; f < HYPER_END_FRAME; f += 2) {
    const done = completedRoomsAtFrame(trace, f);
    const rIdx = Math.max(0, done - 1);
    const n = trace.roomSizes[rIdx];
    const pan = dayToPan(trace.matchDay[rIdx]);
    const tSec = f / BIRTHDAY_FPS;
    const progress = (f - TURBO_END_FRAME) / Math.max(1, HYPER_END_FRAME - TURBO_END_FRAME);
    const isLe23 = n <= 23;
    const noteIndex = Math.min(
      UPPER_LIME_NOTES.length - 1,
      Math.floor(progress * 3) + (Math.floor((f - TURBO_END_FRAME) / 2) % 5),
    );
    const freq = isLe23 ? UPPER_LIME_NOTES[noteIndex] : MID_CYAN_NOTES[noteIndex % MID_CYAN_NOTES.length];
    addKalimbaPluck(buf, tSec, freq, 0.095 + 0.03 * progress, pan * 0.8, 0.095);

    if ((f - TURBO_END_FRAME) % 10 === 0) {
      addWarmPulse(buf, tSec, progress > 0.5 ? 246.94 : 196.0, 0.11, 0.15);
    }
    if (!hit5k && done >= 5000) {
      hit5k = true;
      addBellPing(buf, tSec, 987.77, 0.15, 0, 0.5);
    }
  }

  // 8. 10,000 Locked! Radiant Gmaj9 bell resolution on exact frame 812
  const lockSec = (HYPER_END_FRAME - 1) / BIRTHDAY_FPS;
  const lockChord = [293.66, 392.0, 493.88, 587.33, 739.99, 987.77];
  for (let k = 0; k < lockChord.length; k++) {
    const pan = -0.5 + (1.0 * k) / (lockChord.length - 1);
    addBellPing(buf, lockSec + k * 0.04, lockChord[k], 0.15, pan, 0.85);
  }
  addWarmPulse(buf, lockSec, 98.0, 0.22, 0.7);
  addWarmPadChord(buf, lockSec + 0.08, [196.0, 293.66, 392.0, 493.88], 0.13, 2.8);

  // 9. Final Payoff Reveal Card ("just 23 people. most guess 183.") at Frame 894
  const cardSec = CARD_START_FRAME / BIRTHDAY_FPS;
  const payoffChord = [392.0, 493.88, 587.33, 783.99, 987.77]; // Pure luminous G major
  for (let k = 0; k < payoffChord.length; k++) {
    const pan = -0.45 + (0.9 * k) / (payoffChord.length - 1);
    addBellPing(buf, cardSec + k * 0.05, payoffChord[k], 0.16, pan, 0.95);
  }
  addWarmPulse(buf, cardSec, 98.0, 0.2, 0.85);
  // Warm gentle sustained pad through CTA and into the end-card cosine fade-out
  addWarmPadChord(buf, cardSec + 0.1, [196.0, 293.66, 392.0, 493.88, 587.33], 0.15, 8.4);

  // Gentle master warmth boost (~+2.2 dB) before soft-clip & ceiling normalization
  for (let i = 0; i < buf.totalSamples; i++) {
    buf.left[i] *= 1.28;
    buf.right[i] *= 1.28;
  }

  return finalizeCodeReelWav(buf);
}
