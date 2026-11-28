import { OYREN_END_CARD_FRAMES } from "../brand/OyrenBrand.tsx";
import {
  addBell,
  addBoom,
  addRiser,
  addSoftPad,
  addThud,
  addTick,
  addWhoosh,
  finishHitAudio,
  newHitBuffer,
  noteHz,
  PENTATONIC_MAJOR,
  scaleMidi,
  thinEvents,
} from "../hits/voices.ts";
import {
  clamp,
  clamp01,
  createMulberry32,
  paintPayoffBanner,
  paintSetPieceBackdrop,
  paintSetPieceChrome,
  SETPIECE_LAYOUT,
  SP_COLORS,
} from "./chrome.ts";
import type { SetPieceAudioResult, SetPieceModule, SetPieceSpec } from "./types.ts";

/**
 * SetPieceCornerGrid — "256 TILES: WHICH COLOR TAKES THE BOARD?"
 *
 * 16 x 16 (256-tile) deterministic territory conquest arena centred at (540, 1020):
 * - Starts split into four symmetric 8 x 8 (64-tile) quadrants: LIME, CYAN, VIOLET, CORAL.
 * - Four corner launch pads snap open at t = 0.25 s and fire four team striker orbs.
 * - Each orb glides freely across its own tiles and bounces elastically off any enemy tile,
 *   flipping that tile to its own colour with a white-hot impact flash and harmonic note.
 * - After a 36.0 s countdown with escalating orb speed and multiple lead swings, the colour
 *   holding the most tiles claims the board with a 3.5 s celebration hold.
 */

const FPS = SETPIECE_LAYOUT.fps;
const SUBSTEPS = 5;
const DT = 1 / (FPS * SUBSTEPS);
const MATCH_FRAMES = 36 * FPS; // 2160 frames = 36.0 s
const HOLD_FRAMES = 210; // 3.5 s payoff celebration hold
const TOTAL_FRAMES = MATCH_FRAMES + HOLD_FRAMES;
const LAUNCH_FRAME = 15; // 0.25 s

const GRID_N = 16;
const TOTAL_TILES = GRID_N * GRID_N; // 256
const TILE_PX = 52;
const BOARD_PX = GRID_N * TILE_PX; // 832
const BOARD_LEFT = SETPIECE_LAYOUT.centerX - BOARD_PX / 2; // 124
const BOARD_TOP = 594;
const ORB_R = 14.5;
const TRAIL_LEN = 7;

export const CORNER_GRID_SEED = 20261213;

export interface GridTeam {
  readonly id: number;
  readonly name: string;
  readonly fill: string;
  readonly bright: string;
  readonly dark: string;
  readonly rootMidi: number;
}

export const GRID_TEAMS: readonly GridTeam[] = [
  { id: 0, name: "LIME", fill: "#84cc16", bright: "#c8ff00", dark: "#365314", rootMidi: 60 },
  { id: 1, name: "CYAN", fill: "#0284c7", bright: "#38bdf8", dark: "#0c4a6e", rootMidi: 64 },
  { id: 2, name: "VIOLET", fill: "#7c3aed", bright: "#a78bfa", dark: "#3b0764", rootMidi: 67 },
  { id: 3, name: "CORAL", fill: "#e11d48", bright: "#fb7185", dark: "#4c0519", rootMidi: 72 },
];

export interface TileFlipEvent {
  readonly frame: number;
  readonly t: number;
  readonly team: number;
  readonly col: number;
  readonly row: number;
  readonly pan: number;
}

export interface CornerGridTrace {
  readonly totalFrames: number;
  readonly payoffFrame: number;
  readonly winner: number;
  readonly leadChanges: number;
  readonly flips: readonly TileFlipEvent[];
  readonly grids: Uint8Array; // TOTAL_FRAMES * 256
  readonly counts: Uint16Array; // TOTAL_FRAMES * 4
  readonly orbX: Float32Array; // TOTAL_FRAMES * 4
  readonly orbY: Float32Array; // TOTAL_FRAMES * 4
  readonly orbTrailX: Float32Array; // TOTAL_FRAMES * 4 * TRAIL_LEN
  readonly orbTrailY: Float32Array; // TOTAL_FRAMES * 4 * TRAIL_LEN
  readonly tileFlashAge: Uint8Array; // TOTAL_FRAMES * 256 (0 = no flash, 1..18 frames remaining)
}

let cachedGridTrace: CornerGridTrace | null = null;

export function simulateCornerGrid(seedOverride?: number): CornerGridTrace {
  if (seedOverride === undefined && cachedGridTrace) return cachedGridTrace;

  const rand = createMulberry32(seedOverride ?? CORNER_GRID_SEED);
  const grid = new Uint8Array(TOTAL_TILES);
  const countsCur = new Uint16Array(4);
  for (let r = 0; r < GRID_N; r++) {
    for (let c = 0; c < GRID_N; c++) {
      const team = (r < 8 ? 0 : 2) + (c < 8 ? 0 : 1);
      grid[r * GRID_N + c] = team;
      countsCur[team]++;
    }
  }

  // Orbs start inside their own quadrants near the center seam so the first flips happen inside ~0.7 s!
  const startCoords: readonly [number, number, number][] = [
    [BOARD_LEFT + TILE_PX * 3.5, BOARD_TOP + TILE_PX * 3.5, 0.56 + (rand() - 0.5) * 0.22],
    [BOARD_LEFT + TILE_PX * 12.5, BOARD_TOP + TILE_PX * 3.5, Math.PI - 0.62 + (rand() - 0.5) * 0.22],
    [BOARD_LEFT + TILE_PX * 3.5, BOARD_TOP + TILE_PX * 12.5, -0.68 + (rand() - 0.5) * 0.22],
    [BOARD_LEFT + TILE_PX * 12.5, BOARD_TOP + TILE_PX * 12.5, -Math.PI + 0.52 + (rand() - 0.5) * 0.22],
  ];
  const ox = new Float64Array(4);
  const oy = new Float64Array(4);
  const ovx = new Float64Array(4);
  const ovy = new Float64Array(4);
  const histX = new Float64Array(4 * TRAIL_LEN);
  const histY = new Float64Array(4 * TRAIL_LEN);
  for (let i = 0; i < 4; i++) {
    ox[i] = startCoords[i][0];
    oy[i] = startCoords[i][1];
    for (let h = 0; h < TRAIL_LEN; h++) {
      histX[i * TRAIL_LEN + h] = ox[i];
      histY[i * TRAIL_LEN + h] = oy[i];
    }
  }

  const grids = new Uint8Array(TOTAL_FRAMES * TOTAL_TILES);
  const counts = new Uint16Array(TOTAL_FRAMES * 4);
  const orbX = new Float32Array(TOTAL_FRAMES * 4);
  const orbY = new Float32Array(TOTAL_FRAMES * 4);
  const orbTrailX = new Float32Array(TOTAL_FRAMES * 4 * TRAIL_LEN);
  const orbTrailY = new Float32Array(TOTAL_FRAMES * 4 * TRAIL_LEN);
  const tileFlashAge = new Uint8Array(TOTAL_FRAMES * TOTAL_TILES);
  const flashCur = new Uint8Array(TOTAL_TILES);
  const flips: TileFlipEvent[] = [];

  let prevLeader = -1;
  let leadChanges = 0;

  for (let frame = 0; frame < TOTAL_FRAMES; frame++) {
    if (frame === LAUNCH_FRAME) {
      for (let i = 0; i < 4; i++) {
        const ang = startCoords[i][2];
        const spd = 435;
        ovx[i] = Math.cos(ang) * spd;
        ovy[i] = Math.sin(ang) * spd;
      }
    }

    // Decay tile flash timers
    for (let k = 0; k < TOTAL_TILES; k++) {
      if (flashCur[k] > 0) flashCur[k]--;
    }

    if (frame >= LAUNCH_FRAME && frame < MATCH_FRAMES) {
      const progress = (frame - LAUNCH_FRAME) / Math.max(1, MATCH_FRAMES - LAUNCH_FRAME);
      const targetSpd = 435 + progress * 195;

      for (let sub = 0; sub < SUBSTEPS; sub++) {
        for (let i = 0; i < 4; i++) {
          const prevX = ox[i];
          const prevY = oy[i];
          let nx = prevX + ovx[i] * DT;
          let ny = prevY + ovy[i] * DT;

          // Outer arena wall reflections
          const minX = BOARD_LEFT + ORB_R;
          const maxX = BOARD_LEFT + BOARD_PX - ORB_R;
          const minY = BOARD_TOP + ORB_R;
          const maxY = BOARD_TOP + BOARD_PX - ORB_R;
          if (nx < minX) {
            nx = minX + (minX - nx);
            ovx[i] = Math.abs(ovx[i]);
          } else if (nx > maxX) {
            nx = maxX - (nx - maxX);
            ovx[i] = -Math.abs(ovx[i]);
          }
          if (ny < minY) {
            ny = minY + (minY - ny);
            ovy[i] = Math.abs(ovy[i]);
          } else if (ny > maxY) {
            ny = maxY - (ny - maxY);
            ovy[i] = -Math.abs(ovy[i]);
          }

          // Check leading probe points on orb perimeter against enemy tiles for crisp face-exact bounce + flip!
          const probes: readonly [number, number][] = [
            [nx + (ovx[i] >= 0 ? ORB_R : -ORB_R), ny],
            [nx, ny + (ovy[i] >= 0 ? ORB_R : -ORB_R)],
            [nx, ny],
          ];
          let flipped = false;
          for (let pIdx = 0; pIdx < probes.length && !flipped; pIdx++) {
            const px = probes[pIdx][0];
            const py = probes[pIdx][1];
            const col = Math.floor((px - BOARD_LEFT) / TILE_PX);
            const row = Math.floor((py - BOARD_TOP) / TILE_PX);
            if (col < 0 || col >= GRID_N || row < 0 || row >= GRID_N) continue;
            const cellIdx = row * GRID_N + col;
            const owner = grid[cellIdx];
            if (owner !== i) {
              // Flip enemy tile and bounce off the struck face!
              countsCur[owner]--;
              grid[cellIdx] = i;
              countsCur[i]++;
              flashCur[cellIdx] = 16;

              const tileCx = BOARD_LEFT + (col + 0.5) * TILE_PX;
              const tileCy = BOARD_TOP + (row + 0.5) * TILE_PX;
              const dx = prevX - tileCx;
              const dy = prevY - tileCy;
              if (Math.abs(dx) > Math.abs(dy)) {
                ovx[i] = -ovx[i];
                nx = prevX;
              } else {
                ovy[i] = -ovy[i];
                ny = prevY;
              }
              // Tiny deterministic jitter prevents infinite axis-locked loops
              const jitter = (rand() - 0.5) * 0.08;
              const ca = Math.cos(jitter);
              const sa = Math.sin(jitter);
              const rvx = ovx[i] * ca - ovy[i] * sa;
              const rvy = ovx[i] * sa + ovy[i] * ca;
              const spd = Math.sqrt(rvx * rvx + rvy * rvy) || 1;
              ovx[i] = (rvx / spd) * targetSpd;
              ovy[i] = (rvy / spd) * targetSpd;

              flips.push({
                frame,
                t: frame / FPS,
                team: i,
                col,
                row,
                pan: clamp((tileCx - SETPIECE_LAYOUT.centerX) / (BOARD_PX * 0.5), -0.82, 0.82),
              });
              flipped = true;
            }
          }

          ox[i] = nx;
          oy[i] = ny;
        }
      }

      // Track distinct leader changes after the initial 1 s opening
      if (frame > FPS) {
        let best = 0;
        let bestVal = countsCur[0];
        let tie = false;
        for (let t = 1; t < 4; t++) {
          if (countsCur[t] > bestVal) {
            bestVal = countsCur[t];
            best = t;
            tie = false;
          } else if (countsCur[t] === bestVal) {
            tie = true;
          }
        }
        if (!tie) {
          if (prevLeader >= 0 && best !== prevLeader) leadChanges++;
          prevLeader = best;
        }
      }
    }

    // Record trails
    for (let i = 0; i < 4; i++) {
      const base = i * TRAIL_LEN;
      for (let h = TRAIL_LEN - 1; h > 0; h--) {
        histX[base + h] = histX[base + h - 1];
        histY[base + h] = histY[base + h - 1];
      }
      histX[base] = ox[i];
      histY[base] = oy[i];
    }

    grids.set(grid, frame * TOTAL_TILES);
    counts.set(countsCur, frame * 4);
    tileFlashAge.set(flashCur, frame * TOTAL_TILES);
    for (let i = 0; i < 4; i++) {
      orbX[frame * 4 + i] = ox[i];
      orbY[frame * 4 + i] = oy[i];
      for (let h = 0; h < TRAIL_LEN; h++) {
        orbTrailX[(frame * 4 + i) * TRAIL_LEN + h] = histX[i * TRAIL_LEN + h];
        orbTrailY[(frame * 4 + i) * TRAIL_LEN + h] = histY[i * TRAIL_LEN + h];
      }
    }
  }

  let winner = 0;
  for (let t = 1; t < 4; t++) {
    if (countsCur[t] > countsCur[winner]) winner = t;
  }

  const trace: CornerGridTrace = {
    totalFrames: TOTAL_FRAMES,
    payoffFrame: MATCH_FRAMES,
    winner,
    leadChanges,
    flips,
    grids,
    counts,
    orbX,
    orbY,
    orbTrailX,
    orbTrailY,
    tileFlashAge,
  };
  if (seedOverride === undefined) cachedGridTrace = trace;
  return trace;
}

export function getCornerGridSpec(): SetPieceSpec {
  const trace = simulateCornerGrid();
  return {
    id: "SetPieceCornerGrid",
    slug: "setpiece-corner-grid",
    title: "256 Tiles Territory Grid",
    questionPrefix: "256 TILES:",
    questionHighlight: "WHICH COLOR TAKES THE BOARD?",
    ruleLine1: "4 team orbs launch from 4 corners. Hit an enemy tile to flip it.",
    ruleLine2: "Each orb glides over its own territory. Most tiles at 36 s wins.",
    seed: CORNER_GRID_SEED,
    totalFrames: trace.totalFrames,
    holdFrames: HOLD_FRAMES,
    payoffFrame: trace.payoffFrame,
  };
}

export function paintCornerGridFrame(
  ctx: CanvasRenderingContext2D,
  trace: CornerGridTrace,
  rawFrame: number,
): void {
  const frame = clamp(Math.floor(rawFrame), 0, trace.totalFrames - 1);
  const done = frame >= trace.payoffFrame;
  const payoffT = done ? clamp01((frame - trace.payoffFrame) / 28) : 0;
  const remainingSec = Math.max(0, (trace.payoffFrame - frame) / FPS);

  const cBase = frame * 4;
  let leader = 0;
  for (let i = 1; i < 4; i++) {
    if (trace.counts[cBase + i] > trace.counts[cBase + leader]) leader = i;
  }
  const winTeam = GRID_TEAMS[done ? trace.winner : leader];
  const winCount = trace.counts[cBase + (done ? trace.winner : leader)];

  paintSetPieceBackdrop(ctx, frame, done ? "200, 255, 0" : "56, 189, 248");

  const counterText = done ? `${winTeam.name} WINS!` : `${remainingSec.toFixed(1)}s`;
  const counterColor = done ? winTeam.bright : remainingSec <= 5 ? SP_COLORS.amber : SP_COLORS.ink;
  const subCounterText = done
    ? `${winTeam.name} HOLDS ${winCount} / ${TOTAL_TILES} TILES (${Math.round((winCount / TOTAL_TILES) * 100)}%)`
    : `LEADER: ${winTeam.name} ${winCount} / ${TOTAL_TILES} (${Math.round((winCount / TOTAL_TILES) * 100)}%)`;

  paintSetPieceChrome(ctx, {
    questionPrefix: "256 TILES:",
    questionHighlight: "WHICH COLOR TAKES THE BOARD?",
    ruleLine1: "4 team orbs launch from 4 corners. Hit an enemy tile to flip it.",
    ruleLine2: "Each orb glides over its own territory. Most tiles at 36 s wins.",
    counterText,
    counterColor,
    subCounterText,
    progress: clamp01(frame / trace.payoffFrame),
    seed: CORNER_GRID_SEED,
  });

  ctx.save();
  // Board outer chassis
  const pad = 10;
  ctx.fillStyle = "#060c14";
  ctx.strokeStyle = done ? winTeam.bright : "rgba(158, 178, 196, 0.34)";
  ctx.lineWidth = done ? 4.5 : 2.5;
  ctx.beginPath();
  ctx.roundRect(BOARD_LEFT - pad, BOARD_TOP - pad, BOARD_PX + pad * 2, BOARD_PX + pad * 2, 20);
  ctx.fill();
  ctx.stroke();

  // Draw all 256 territory tiles
  const gBase = frame * TOTAL_TILES;
  const gap = 3;
  for (let r = 0; r < GRID_N; r++) {
    for (let c = 0; c < GRID_N; c++) {
      const idx = r * GRID_N + c;
      const owner = trace.grids[gBase + idx];
      const team = GRID_TEAMS[owner];
      const flash = trace.tileFlashAge[gBase + idx] / 16;
      const x = BOARD_LEFT + c * TILE_PX + gap * 0.5;
      const y = BOARD_TOP + r * TILE_PX + gap * 0.5;
      const w = TILE_PX - gap;

      ctx.fillStyle = done && owner !== trace.winner ? team.dark : team.fill;
      ctx.beginPath();
      ctx.roundRect(x, y, w, w, 7);
      ctx.fill();

      // Subtle top inner highlight bevel
      ctx.fillStyle = done && owner === trace.winner
        ? `rgba(255, 255, 255, ${(0.18 + 0.14 * Math.sin(frame * 0.25)).toFixed(3)})`
        : "rgba(255, 255, 255, 0.12)";
      ctx.fillRect(x + 4, y + 3, w - 8, 5);

      // White-hot impact flash when flipped
      if (flash > 0.01) {
        ctx.fillStyle = `rgba(255, 255, 255, ${(flash * 0.85).toFixed(3)})`;
        ctx.beginPath();
        ctx.roundRect(x, y, w, w, 7);
        ctx.fill();
      }
    }
  }

  // Draw the 4 team striker orbs with crisp comet wakes & dark contrast rings
  for (let i = 0; i < 4; i++) {
    const team = GRID_TEAMS[i];
    for (let h = TRAIL_LEN - 1; h >= 1; h--) {
      const tx = trace.orbTrailX[(frame * 4 + i) * TRAIL_LEN + h];
      const ty = trace.orbTrailY[(frame * 4 + i) * TRAIL_LEN + h];
      const frac = 1 - h / TRAIL_LEN;
      ctx.fillStyle = "#ffffff";
      ctx.globalAlpha = frac * 0.36;
      ctx.beginPath();
      ctx.arc(tx, ty, ORB_R * (0.4 + 0.5 * frac), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const x = trace.orbX[frame * 4 + i];
    const y = trace.orbY[frame * 4 + i];
    ctx.beginPath();
    ctx.arc(x, y, ORB_R + 4, 0, Math.PI * 2);
    ctx.fillStyle = "#03070b";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, ORB_R, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, ORB_R * 0.58, 0, Math.PI * 2);
    ctx.fillStyle = team.bright;
    ctx.fill();
  }

  // Live 4-segment territory share bar right under the board (y = 1468..1486)
  const barY = BOARD_TOP + BOARD_PX + 36;
  const barH = 18;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(BOARD_LEFT, barY, BOARD_PX, barH, 9);
  ctx.clip();
  let curX = BOARD_LEFT;
  for (let i = 0; i < 4; i++) {
    const segW = (trace.counts[cBase + i] / TOTAL_TILES) * BOARD_PX;
    ctx.fillStyle = GRID_TEAMS[i].bright;
    ctx.fillRect(curX, barY, segW + 0.5, barH);
    curX += segW;
  }
  ctx.restore();

  // Four crisp team tile counters below the bar (y = 1528)
  const labelY = barY + 52;
  const colW = BOARD_PX / 4;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i < 4; i++) {
    const team = GRID_TEAMS[i];
    const cx = BOARD_LEFT + (i + 0.5) * colW;
    const cnt = trace.counts[cBase + i];
    ctx.fillStyle = team.bright;
    ctx.beginPath();
    ctx.roundRect(cx - 82, labelY - 22, 164, 44, 12);
    ctx.fillStyle = "rgba(8, 16, 24, 0.9)";
    ctx.fill();
    ctx.strokeStyle = i === (done ? trace.winner : leader) ? team.bright : "rgba(158, 178, 196, 0.25)";
    ctx.lineWidth = i === (done ? trace.winner : leader) ? 2.5 : 1.2;
    ctx.stroke();

    ctx.fillStyle = team.bright;
    ctx.font = '800 22px ui-monospace, "JetBrains Mono", monospace';
    ctx.fillText(`${team.name} ${cnt}`, cx, labelY + 1);
  }

  if (done) {
    paintPayoffBanner(
      ctx,
      BOARD_TOP + BOARD_PX * 0.5,
      `${winTeam.name} WINS!`,
      `${winCount} / ${TOTAL_TILES} TILES CLAIMED AT 36.0s`,
      payoffT,
    );
  }

  ctx.restore();
}

export function synthesizeCornerGridAudio(trace: CornerGridTrace): SetPieceAudioResult {
  const audioFrames = trace.totalFrames + OYREN_END_CARD_FRAMES;
  const buf = newHitBuffer(audioFrames);
  const payoffSec = trace.payoffFrame / FPS;

  addSoftPad(buf, { startSec: 0.1, durSec: payoffSec + 2.0, freqs: [130.81, 196.0], gain: 0.044 });
  addSoftPad(buf, { startSec: payoffSec * 0.5, durSec: payoffSec * 0.5 + 2.0, freqs: [164.81, 246.94], gain: 0.036 });

  // Launch snap
  const launchSec = LAUNCH_FRAME / FPS;
  addThud(buf, { t: launchSec, gain: 0.34, hz: 115, pan: 0 });
  addTick(buf, { t: launchSec, gain: 0.2, hz: 1200, pan: 0 });

  // Crisp panned pentatonic chimes on tile flips (thinned to max 16/s so sparkling and musical)
  const flips = thinEvents(trace.flips, 16);
  for (let i = 0; i < flips.length; i++) {
    const fl = flips[i];
    const team = GRID_TEAMS[fl.team];
    const midi = scaleMidi(team.rootMidi, PENTATONIC_MAJOR, (fl.col + fl.row) % 7);
    addBell(buf, {
      t: fl.t,
      freq: noteHz(midi),
      gain: 0.095,
      pan: fl.pan,
      decay: 9.2,
      durSec: 0.26,
    });
    if (i % 3 === 0) {
      addTick(buf, { t: fl.t, gain: 0.045, hz: 920 + fl.team * 120, pan: fl.pan });
    }
  }

  // Final 3-second countdown tension ticks & decisive victory chord ringing into end card
  addRiser(buf, { t: payoffSec - 1.5, durSec: 1.5, gain: 0.14, fromHz: 220, toHz: 784 });
  for (const s of [3, 2, 1]) {
    addTick(buf, { t: payoffSec - s, gain: 0.16, hz: 1320, pan: 0 });
  }
  addBoom(buf, { t: payoffSec, gain: 0.55, seed: 88 });
  addWhoosh(buf, { t: payoffSec, durSec: 0.7, gain: 0.2, fromHz: 300, toHz: 1400, seed: 91 });
  for (const [delay, midi, pan] of [
    [0.02, 60, 0],
    [0.08, 64, -0.32],
    [0.14, 67, 0.32],
    [0.2, 72, -0.18],
    [0.26, 76, 0.18],
  ] as const) {
    addBell(buf, { t: payoffSec + delay, freq: noteHz(midi), gain: 0.22, pan, decay: 0.88, durSec: 4.6 });
  }
  addSoftPad(buf, { startSec: payoffSec, durSec: 5.8, freqs: [noteHz(48), noteHz(60), noteHz(67)], gain: 0.14 });

  const out = finishHitAudio(buf);
  let peak = 0;
  let sq = 0;
  for (let i = 0; i < out.buffer.left.length; i++) {
    const l = out.buffer.left[i];
    const r = out.buffer.right[i];
    const a = Math.max(Math.abs(l), Math.abs(r));
    if (a > peak) peak = a;
    sq += l * l + r * r;
  }
  const rms = Math.sqrt(sq / Math.max(1, out.buffer.left.length * 2));
  return {
    wav: out.wav,
    peakDb: 20 * Math.log10(Math.max(1e-9, peak)),
    rmsDb: 20 * Math.log10(Math.max(1e-9, rms)),
  };
}

export const CORNER_GRID_SETPIECE: SetPieceModule<CornerGridTrace> = {
  get spec() {
    return getCornerGridSpec();
  },
  simulate: () => simulateCornerGrid(),
  paint: paintCornerGridFrame,
  synthesizeAudio: synthesizeCornerGridAudio,
};
