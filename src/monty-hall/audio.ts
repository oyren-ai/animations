import { addBellPing, finalizeCodeReelWav, type StereoCanvas } from "../code-reels/audio.ts";
import type { CodeReelAudioResult } from "../code-reels/types.ts";
import {
  CARD_START_FRAME,
  FAST_END_FRAME,
  FAST_FRAMES_PER_GAME,
  FAST_GAMES_COUNT,
  HYPER_END_FRAME,
  MONTY_FPS,
  RAPID_END_FRAME,
  SLOW_END_FRAME,
  SLOW_GAME_COUNT,
  TURBO_END_FRAME,
  frameViewAt,
  readGame,
  type MontyHallTrace,
} from "./sim.ts";

/**
 * Pleasant, purely procedural 48 kHz stereo audio for MontyHall10000.
 * Every sound is driven by real simulation events (pick, host goat reveal, switch glide,
 * car win chimes, speed-gear arpeggios, rhythmic high-speed outcome plucks, milestones, and closing chord).
 */
export const MONTY_SR = 48000;

const DOOR_PAN = [-0.55, 0, 0.55] as const;

// Consonant D-major pentatonic palette
const STAY_NOTES = [293.66, 329.63, 369.99] as const; // D4, E4, F#4
const SWITCH_NOTES = [440.0, 493.88, 587.33, 659.26, 739.99] as const; // A4, B4, D5, E5, F#5

function createMontyCanvas(totalFrames: number): StereoCanvas {
  const totalSamples = Math.round((totalFrames * MONTY_SR) / MONTY_FPS);
  return {
    left: new Float32Array(totalSamples),
    right: new Float32Array(totalSamples),
    sampleRate: MONTY_SR,
    totalSamples,
  };
}

function panGains(pan: number): [number, number] {
  const clamped = Math.max(-1, Math.min(1, pan));
  const angle = (clamped + 1) * Math.PI * 0.25;
  return [Math.cos(angle), Math.sin(angle)];
}

/** Warm acoustic marimba / kalimba pluck with smooth attack and mellow overtones. */
function addMarimbaPluck(
  buf: StereoCanvas,
  timeSec: number,
  freqHz: number,
  amp: number,
  pan = 0,
  decaySec = 0.16,
): void {
  const sr = buf.sampleRate;
  const start = Math.round(timeSec * sr);
  const count = Math.round(Math.min(decaySec * 4.5, 0.85) * sr);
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
        0.2 * Math.sin(2 * w * i) * Math.exp(-t * 22) +
        0.07 * Math.sin(4 * w * i) * Math.exp(-t * 75)) *
      amp *
      env;
    buf.left[idx] += sig * gL;
    buf.right[idx] += sig * gR;
  }
}

/** Soft rounded wooden knock for a door swinging open. */
function addDoorKnock(buf: StereoCanvas, timeSec: number, amp: number, pan = 0): void {
  const sr = buf.sampleRate;
  const start = Math.round(timeSec * sr);
  const count = Math.round(0.055 * sr);
  if (start >= buf.totalSamples) return;
  const [gL, gR] = panGains(pan);
  let phase = 0;
  for (let i = 0; i < count; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= buf.totalSamples) continue;
    const t = i / sr;
    const f = 135 + 95 * Math.exp(-t * 60);
    phase += (2 * Math.PI * f) / sr;
    const env = Math.min(1, t / 0.0025) * Math.exp(-t * 62);
    const sig = Math.sin(phase) * amp * env;
    buf.left[idx] += sig * gL;
    buf.right[idx] += sig * gR;
  }
}

/** Uplifting 4-note ascending pentatonic flourish when playback shifts up a speed gear. */
function addSpeedUpFlourish(buf: StereoCanvas, frame: number, gearIndex: number): void {
  const t0 = frame / MONTY_FPS;
  const rootMult = [1, 1.122, 1.26, 1.498][gearIndex % 4];
  const notes = [293.66, 369.99, 440.0, 587.33];
  for (let i = 0; i < notes.length; i++) {
    addMarimbaPluck(buf, t0 + i * 0.04, notes[i] * rootMult, 0.13, -0.35 + i * 0.23, 0.18);
  }
}

export function synthesizeMontyHallAudio(trace: MontyHallTrace): CodeReelAudioResult {
  const buf = createMontyCanvas(trace.totalFrames);

  // 1. Intro: 3 doors light up left -> center -> right
  addMarimbaPluck(buf, 0.08, 293.66, 0.14, DOOR_PAN[0], 0.24);
  addMarimbaPluck(buf, 0.24, 369.99, 0.14, DOOR_PAN[1], 0.24);
  addMarimbaPluck(buf, 0.4, 440.0, 0.15, DOOR_PAN[2], 0.28);

  // 2. Slow walkthrough (Games 1..5): every action produces its own spatialized sound
  for (const sched of trace.slowSchedule) {
    const g = readGame(trace, sched.gameIndex);
    const pickT = sched.pickFrame / MONTY_FPS;
    const hostT = sched.hostFrame / MONTY_FPS;
    const forkT = sched.forkFrame / MONTY_FPS;
    const revealT = sched.revealFrame / MONTY_FPS;
    const countT = sched.countFrame / MONTY_FPS;

    // Pick tap
    addMarimbaPluck(buf, pickT, 440.0, 0.18, DOOR_PAN[g.pick], 0.18);

    // Host opens goat door: wooden knock + playful soft descending two-note goat pluck
    addDoorKnock(buf, hostT, 0.15, DOOR_PAN[g.host]);
    addMarimbaPluck(buf, hostT + 0.05, 329.63, 0.13, DOOR_PAN[g.host], 0.14);
    addMarimbaPluck(buf, hostT + 0.14, 246.94, 0.13, DOOR_PAN[g.host], 0.18);

    // Stay vs Switch fork: airy rising glide panning from picked door to switched door
    const glideFreqs = [440.0, 493.88, 587.33];
    for (let k = 0; k < glideFreqs.length; k++) {
      const frac = k / (glideFreqs.length - 1);
      const pan = DOOR_PAN[g.pick] + (DOOR_PAN[g.switched] - DOOR_PAN[g.pick]) * frac;
      addMarimbaPluck(buf, forkT + k * 0.05, glideFreqs[k], 0.11, pan, 0.14);
    }

    // Reveal doors opening + car win chime
    addDoorKnock(buf, revealT, 0.16, DOOR_PAN[g.car]);
    if (g.switchWon) {
      addBellPing(buf, countT, 587.33, 0.16, DOOR_PAN[g.car], 0.34);
      addBellPing(buf, countT + 0.045, 739.99, 0.15, DOOR_PAN[g.car], 0.36);
      addBellPing(buf, countT + 0.09, 1174.66, 0.12, DOOR_PAN[g.car], 0.42);
    } else {
      addBellPing(buf, countT, 293.66, 0.17, DOOR_PAN[g.car], 0.32);
      addBellPing(buf, countT + 0.05, 440.0, 0.15, DOOR_PAN[g.car], 0.36);
    }
  }

  // 3. Speed-up transition flourishes
  addSpeedUpFlourish(buf, SLOW_END_FRAME, 0);
  addSpeedUpFlourish(buf, FAST_END_FRAME, 1);
  addSpeedUpFlourish(buf, RAPID_END_FRAME, 2);
  addSpeedUpFlourish(buf, TURBO_END_FRAME, 3);

  // 4. Fast Doors (Games 6..25, 5 games/s): crisp spatial outcome pluck on every game's reveal
  for (let i = 0; i < FAST_GAMES_COUNT; i++) {
    const gameIdx = SLOW_GAME_COUNT + i;
    const g = readGame(trace, gameIdx);
    const revealFrame = SLOW_END_FRAME + i * FAST_FRAMES_PER_GAME + 3;
    const t = revealFrame / MONTY_FPS;
    if (g.switchWon) {
      const hz = SWITCH_NOTES[gameIdx % SWITCH_NOTES.length];
      addMarimbaPluck(buf, t, hz, 0.15, 0.38, 0.15);
    } else {
      const hz = STAY_NOTES[gameIdx % STAY_NOTES.length];
      addMarimbaPluck(buf, t, hz, 0.14, -0.38, 0.15);
    }
    // Special bright bell when Switch overtakes Stay!
    if (gameIdx + 1 === trace.overtakeGame) {
      addBellPing(buf, t + 0.02, 1174.66, 0.17, 0.25, 0.48);
    }
  }

  // 5. Rapid / Turbo / Hyper (Games 26..10,000): rhythmic soft marimba cascade driven by real games
  const milestones = new Set([100, 1000, 5000]);
  let prevCompleted = SLOW_GAME_COUNT + FAST_GAMES_COUNT;

  for (let f = FAST_END_FRAME; f < HYPER_END_FRAME; f++) {
    const view = frameViewAt(trace, f);
    const t = f / MONTY_FPS;

    // Milestone bells when crossing 100, 1,000, 5,000
    for (const m of milestones) {
      if (prevCompleted < m && view.completedGames >= m) {
        const bellHz = m === 100 ? 739.99 : m === 1000 ? 880.0 : 1174.66;
        addBellPing(buf, t, bellHz, 0.18, 0, 0.45);
      }
    }
    prevCompleted = view.completedGames;

    // Gentle rhythmic plucks every 2 frames (15 notes/sec) reflecting the real latest game
    if ((f - FAST_END_FRAME) % 2 === 0 && view.activeGame) {
      const g = view.activeGame;
      const switchRate = view.completedGames > 0 ? view.switchWins / view.completedGames : 0.5;
      if (g.switchWon) {
        const noteIdx = Math.min(SWITCH_NOTES.length - 1, Math.floor(switchRate * SWITCH_NOTES.length));
        const hz = SWITCH_NOTES[(noteIdx + (f % 2)) % SWITCH_NOTES.length];
        addMarimbaPluck(buf, t, hz, 0.1, 0.42, 0.12);
      } else {
        const hz = STAY_NOTES[f % STAY_NOTES.length];
        addMarimbaPluck(buf, t, hz, 0.095, -0.42, 0.12);
      }
    }
  }

  // 6. 10,000 complete hit: warm resolving D-major-9 bell chord
  const doneT = (HYPER_END_FRAME - 1) / MONTY_FPS;
  const doneChord = [293.66, 369.99, 440.0, 659.26, 880.0, 1174.66];
  for (let i = 0; i < doneChord.length; i++) {
    const pan = -0.45 + (0.9 * i) / (doneChord.length - 1);
    addBellPing(buf, doneT + i * 0.04, doneChord[i], 0.15, pan, 0.65);
  }

  // 7. Final payoff card beats & punchline chord
  addBellPing(buf, (CARD_START_FRAME + 8) / MONTY_FPS, 739.99, 0.14, 0.3, 0.34);
  addBellPing(buf, (CARD_START_FRAME + 20) / MONTY_FPS, 440.0, 0.13, -0.3, 0.34);
  addMarimbaPluck(buf, (CARD_START_FRAME + 36) / MONTY_FPS, 587.33, 0.13, -0.2, 0.26);
  addMarimbaPluck(buf, (CARD_START_FRAME + 40) / MONTY_FPS, 739.99, 0.13, 0.2, 0.28);

  // Closing punchline ("Still think it is 50/50?")
  const punchT = (CARD_START_FRAME + 64) / MONTY_FPS;
  const closeChord = [293.66, 440.0, 587.33, 739.99, 1174.66];
  for (let i = 0; i < closeChord.length; i++) {
    const pan = -0.4 + (0.8 * i) / (closeChord.length - 1);
    addBellPing(buf, punchT + i * 0.045, closeChord[i], 0.13, pan, 0.85);
  }

  // Gentle warmth gain before soft-clip master so mobile playback sits near -19 dBFS RMS / -2.5 dBFS peak
  for (let i = 0; i < buf.totalSamples; i++) {
    buf.left[i] *= 1.32;
    buf.right[i] *= 1.32;
  }

  return finalizeCodeReelWav(buf);
}
