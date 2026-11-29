import { VIDEO } from "../settings.ts";
import { mulberry32 } from "../shared/prng.ts";
import { addBellPing, addMechanicalTick, addPayoffChord, createStereoCanvas, finalizeCodeReelWav } from "./audio.ts";
import {
  clamp01,
  CODE_REEL_LAYOUT,
  CR_COLORS,
  CR_FONT,
  CR_MONO,
  CR_SYNTAX,
  drawRoundedRect,
  paintCodeReelBackdrop,
  paintCodeReelHeader,
  paintLiveCodeCard,
  paintPayoffBanner,
} from "./chrome.ts";
import type { CodeLine, CodeReelAudioResult, CodeReelModule, CodeReelSpec } from "./types.ts";

const GRID_COLS = 19;
const GRID_ROWS = 17;
const MAZE_SEED = 20261129;

const N_BIT = 1;
const E_BIT = 2;
const S_BIT = 4;
const W_BIT = 8;

const DIRS: ReadonlyArray<{ dx: number; dy: number; bit: number; opp: number }> = [
  { dx: 0, dy: -1, bit: N_BIT, opp: S_BIT },
  { dx: 1, dy: 0, bit: E_BIT, opp: W_BIT },
  { dx: 0, dy: 1, bit: S_BIT, opp: N_BIT },
  { dx: -1, dy: 0, bit: W_BIT, opp: E_BIT },
];

export type AlgoId = "bfs" | "dfs" | "greedy" | "astar";

interface AlgoMeta {
  readonly id: AlgoId;
  readonly label: string;
  readonly rule: string;
  readonly color: string;
  readonly fillRgba: string;
  readonly pan: number;
  readonly quadCol: 0 | 1;
  readonly quadRow: 0 | 1;
  readonly codeLine: number;
}

const ALGOS: readonly AlgoMeta[] = [
  {
    id: "bfs",
    label: "BFS",
    rule: "queue.shift()",
    color: CR_COLORS.cyan,
    fillRgba: "rgba(56, 189, 248, 0.28)",
    pan: -0.55,
    quadCol: 0,
    quadRow: 0,
    codeLine: 1,
  },
  {
    id: "dfs",
    label: "DFS",
    rule: "stack.pop()",
    color: CR_COLORS.coral,
    fillRgba: "rgba(251, 113, 133, 0.28)",
    pan: 0.55,
    quadCol: 1,
    quadRow: 0,
    codeLine: 2,
  },
  {
    id: "greedy",
    label: "GREEDY",
    rule: "popMin(h)",
    color: CR_COLORS.amber,
    fillRgba: "rgba(251, 191, 36, 0.28)",
    pan: -0.55,
    quadCol: 0,
    quadRow: 1,
    codeLine: 3,
  },
  {
    id: "astar",
    label: "A*",
    rule: "popMin(g + h)",
    color: CR_COLORS.lime,
    fillRgba: "rgba(200, 255, 0, 0.26)",
    pan: 0.55,
    quadCol: 1,
    quadRow: 1,
    codeLine: 4,
  },
];

const CODE_LINES: readonly CodeLine[] = [
  {
    tokens: [
      { text: "function ", color: CR_SYNTAX.kw },
      { text: "stepSearch", color: CR_SYNTAX.fn },
      { text: "(mode, frontier, goal) {", color: CR_SYNTAX.ident },
    ],
  },
  {
    tokens: [
      { text: "  if (mode === ", color: CR_SYNTAX.kw },
      { text: '"BFS"', color: CR_SYNTAX.str },
      { text: ")    node = frontier.", color: CR_SYNTAX.ident },
      { text: "shift", color: CR_SYNTAX.fn },
      { text: "();", color: CR_SYNTAX.ident },
    ],
  },
  {
    tokens: [
      { text: "  if (mode === ", color: CR_SYNTAX.kw },
      { text: '"DFS"', color: CR_SYNTAX.str },
      { text: ")    node = frontier.", color: CR_SYNTAX.ident },
      { text: "pop", color: CR_SYNTAX.fn },
      { text: "();", color: CR_SYNTAX.ident },
    ],
  },
  {
    tokens: [
      { text: "  if (mode === ", color: CR_SYNTAX.kw },
      { text: '"GREEDY"', color: CR_SYNTAX.str },
      { text: ") node = ", color: CR_SYNTAX.ident },
      { text: "popMin", color: CR_SYNTAX.fn },
      { text: "(frontier, h);", color: CR_SYNTAX.ident },
    ],
  },
  {
    tokens: [
      { text: "  if (mode === ", color: CR_SYNTAX.kw },
      { text: '"A*"', color: CR_SYNTAX.str },
      { text: ")     node = ", color: CR_SYNTAX.ident },
      { text: "popMin", color: CR_SYNTAX.fn },
      { text: "(frontier, g + h);", color: CR_SYNTAX.ident },
    ],
  },
  {
    tokens: [
      { text: "  if (node === goal) ", color: CR_SYNTAX.kw },
      { text: "return ", color: CR_SYNTAX.kw },
      { text: "reconstructPath", color: CR_SYNTAX.fn },
      { text: "(node); }", color: CR_SYNTAX.ident },
    ],
  },
];

export interface AlgoRun {
  readonly id: AlgoId;
  /** Ordered cell indices visited one per step. */
  readonly visitedOrder: readonly number[];
  /** Shortest/found path from start to goal (cell indices). */
  readonly path: readonly number[];
  /** Frame at which this algorithm visits the goal cell. */
  readonly solveFrame: number;
  /** 1..4 finish rank. */
  readonly rank: number;
}

export interface AlgoRaceTrace {
  readonly cols: number;
  readonly rows: number;
  readonly walls: Uint8Array;
  readonly startIdx: number;
  readonly goalIdx: number;
  readonly optimalPathLen: number;
  readonly stepsPerSecond: number;
  readonly runs: Record<AlgoId, AlgoRun>;
  readonly winnerId: AlgoId;
  readonly firstSolveFrame: number;
  readonly lastSolveFrame: number;
  readonly totalFrames: number;
}

function cellIndex(x: number, y: number): number {
  return y * GRID_COLS + x;
}

function manhattan(a: number, b: number): number {
  const ax = a % GRID_COLS;
  const ay = Math.floor(a / GRID_COLS);
  const bx = b % GRID_COLS;
  const by = Math.floor(b / GRID_COLS);
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

/** Generate a deterministic braided labyrinth with a deliberate central horseshoe decoy. */
function generateMaze(seed: number): Uint8Array {
  const rand = mulberry32(seed);
  const total = GRID_COLS * GRID_ROWS;
  const passages = new Uint8Array(total);
  const seen = new Uint8Array(total);

  // Iterative randomized DFS spanning tree
  const stack: number[] = [0];
  seen[0] = 1;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const cx = cur % GRID_COLS;
    const cy = Math.floor(cur / GRID_COLS);
    const candidates: Array<{ next: number; bit: number; opp: number }> = [];
    for (const d of DIRS) {
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      if (nx < 0 || nx >= GRID_COLS || ny < 0 || ny >= GRID_ROWS) continue;
      const ni = cellIndex(nx, ny);
      if (!seen[ni]) candidates.push({ next: ni, bit: d.bit, opp: d.opp });
    }
    if (candidates.length === 0) {
      stack.pop();
      continue;
    }
    const pick = candidates[Math.floor(rand() * candidates.length)];
    passages[cur] |= pick.bit;
    passages[pick.next] |= pick.opp;
    seen[pick.next] = 1;
    stack.push(pick.next);
  }

  // Braid ~11% extra loops so BFS/A* can beat DFS/Greedy on path length as well as speed
  for (let y = 1; y < GRID_ROWS - 1; y++) {
    for (let x = 1; x < GRID_COLS - 1; x++) {
      if (rand() > 0.11) continue;
      const idx = cellIndex(x, y);
      const d = DIRS[Math.floor(rand() * DIRS.length)];
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (nx < 0 || nx >= GRID_COLS || ny < 0 || ny >= GRID_ROWS) continue;
      const ni = cellIndex(nx, ny);
      passages[idx] |= d.bit;
      passages[ni] |= d.opp;
    }
  }
  return passages;
}

function neighbors(passages: Uint8Array, idx: number): number[] {
  const mask = passages[idx];
  const x = idx % GRID_COLS;
  const y = Math.floor(idx / GRID_COLS);
  const out: number[] = [];
  for (const d of DIRS) {
    if (mask & d.bit) out.push(cellIndex(x + d.dx, y + d.dy));
  }
  return out;
}

function solveMaze(
  passages: Uint8Array,
  startIdx: number,
  goalIdx: number,
  mode: AlgoId,
): { visitedOrder: number[]; path: number[] } {
  const total = GRID_COLS * GRID_ROWS;
  const parent = new Int32Array(total).fill(-1);
  const gScore = new Int32Array(total).fill(1e9);
  const closed = new Uint8Array(total);
  const visitedOrder: number[] = [];

  if (mode === "bfs") {
    const queue: number[] = [startIdx];
    const inQueue = new Uint8Array(total);
    inQueue[startIdx] = 1;
    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      visitedOrder.push(cur);
      if (cur === goalIdx) break;
      for (const nb of neighbors(passages, cur)) {
        if (!inQueue[nb]) {
          inQueue[nb] = 1;
          parent[nb] = cur;
          queue.push(nb);
        }
      }
    }
  } else if (mode === "dfs") {
    const stack: number[] = [startIdx];
    const discovered = new Uint8Array(total);
    discovered[startIdx] = 1;
    while (stack.length > 0) {
      const cur = stack.pop()!;
      visitedOrder.push(cur);
      if (cur === goalIdx) break;
      const nbs = neighbors(passages, cur);
      // Reverse push order for natural N/E/S/W exploration
      for (let i = nbs.length - 1; i >= 0; i--) {
        const nb = nbs[i];
        if (!discovered[nb]) {
          discovered[nb] = 1;
          parent[nb] = cur;
          stack.push(nb);
        }
      }
    }
  } else {
    // Greedy Best-First (f = h) or A* (f = g + h)
    const open: Array<{ idx: number; f: number; h: number; seq: number }> = [];
    let seq = 0;
    gScore[startIdx] = 0;
    const h0 = manhattan(startIdx, goalIdx);
    open.push({ idx: startIdx, f: h0, h: h0, seq: seq++ });

    while (open.length > 0) {
      let bestPos = 0;
      for (let i = 1; i < open.length; i++) {
        const a = open[i];
        const b = open[bestPos];
        if (a.f < b.f || (a.f === b.f && a.h < b.h) || (a.f === b.f && a.h === b.h && a.seq < b.seq)) {
          bestPos = i;
        }
      }
      const { idx: cur } = open.splice(bestPos, 1)[0];
      if (closed[cur]) continue;
      closed[cur] = 1;
      visitedOrder.push(cur);
      if (cur === goalIdx) break;

      for (const nb of neighbors(passages, cur)) {
        if (closed[nb]) continue;
        const tentativeG = gScore[cur] + 1;
        if (tentativeG < gScore[nb]) {
          gScore[nb] = tentativeG;
          parent[nb] = cur;
          const h = manhattan(nb, goalIdx);
          const f = mode === "greedy" ? h : tentativeG + h;
          open.push({ idx: nb, f, h, seq: seq++ });
        }
      }
    }
  }

  const path: number[] = [];
  let p = goalIdx;
  while (p !== -1) {
    path.push(p);
    if (p === startIdx) break;
    p = parent[p];
  }
  path.reverse();
  return { visitedOrder, path };
}

const START_DELAY_FRAMES = 36; // 0.6 s beat to read frame-0 hook before probes launch
const HOLD_FRAMES = VIDEO.fps * 3.2;

let cachedTrace: AlgoRaceTrace | null = null;

export function simulateAlgoRace(): AlgoRaceTrace {
  if (cachedTrace) return cachedTrace;

  const walls = generateMaze(MAZE_SEED);
  const startIdx = cellIndex(0, 0);
  const goalIdx = cellIndex(GRID_COLS - 1, GRID_ROWS - 1);

  const raw: Record<AlgoId, { visitedOrder: number[]; path: number[] }> = {
    bfs: solveMaze(walls, startIdx, goalIdx, "bfs"),
    dfs: solveMaze(walls, startIdx, goalIdx, "dfs"),
    greedy: solveMaze(walls, startIdx, goalIdx, "greedy"),
    astar: solveMaze(walls, startIdx, goalIdx, "astar"),
  };

  // Pace so the slowest solver finishes right at ~23.2 s and the winner hits ~12..18 s
  const maxSteps = Math.max(
    raw.bfs.visitedOrder.length,
    raw.dfs.visitedOrder.length,
    raw.greedy.visitedOrder.length,
    raw.astar.visitedOrder.length,
  );
  const raceWindowSec = 22.8;
  const stepsPerSecond = maxSteps / raceWindowSec;

  const ordered = (["bfs", "dfs", "greedy", "astar"] as const)
    .map((id) => ({
      id,
      solveFrame: START_DELAY_FRAMES + Math.round((raw[id].visitedOrder.length / stepsPerSecond) * VIDEO.fps),
    }))
    .sort((a, b) => a.solveFrame - b.solveFrame || raw[a.id].path.length - raw[b.id].path.length);

  const rankMap = new Map<AlgoId, number>();
  ordered.forEach((item, idx) => rankMap.set(item.id, idx + 1));

  const runs = {} as Record<AlgoId, AlgoRun>;
  for (const id of ["bfs", "dfs", "greedy", "astar"] as const) {
    const solveFrame =
      START_DELAY_FRAMES + Math.round((raw[id].visitedOrder.length / stepsPerSecond) * VIDEO.fps);
    runs[id] = {
      id,
      visitedOrder: raw[id].visitedOrder,
      path: raw[id].path,
      solveFrame,
      rank: rankMap.get(id)!,
    };
  }

  const firstSolveFrame = ordered[0].solveFrame;
  const lastSolveFrame = ordered[ordered.length - 1].solveFrame;
  const totalFrames = lastSolveFrame + HOLD_FRAMES;

  cachedTrace = {
    cols: GRID_COLS,
    rows: GRID_ROWS,
    walls,
    startIdx,
    goalIdx,
    optimalPathLen: raw.bfs.path.length - 1,
    stepsPerSecond,
    runs,
    winnerId: ordered[0].id,
    firstSolveFrame,
    lastSolveFrame,
    totalFrames,
  };
  return cachedTrace;
}

const initialTrace = simulateAlgoRace();

export const ALGO_RACE_SPEC: CodeReelSpec = {
  id: "AlgoRaceMaze",
  slug: "code-reel-algo-race",
  title: "4 Algorithms, 1 Maze",
  sourcePath: "src/code-reels/algo-race-maze.ts",
  questionPrefix: "4 ALGORITHMS · 1 MAZE:",
  questionHighlight: "WHO SOLVES IT FIRST?",
  ruleLine: "Identical labyrinth · BFS vs DFS vs Greedy vs A* · Same step clock",
  seed: MAZE_SEED,
  totalFrames: initialTrace.totalFrames,
  payoffFrame: initialTrace.firstSolveFrame,
  holdFrames: HOLD_FRAMES,
};

function paintQuadrant(
  ctx: CanvasRenderingContext2D,
  trace: AlgoRaceTrace,
  meta: AlgoMeta,
  frame: number,
  qx: number,
  qy: number,
  qw: number,
  qh: number,
): { steps: number; solved: boolean } {
  const run = trace.runs[meta.id];
  const elapsedSec = Math.max(0, (frame - START_DELAY_FRAMES) / VIDEO.fps);
  const rawSteps = Math.floor(elapsedSec * trace.stepsPerSecond);
  const steps = Math.min(run.visitedOrder.length, Math.max(1, rawSteps));
  const solved = frame >= run.solveFrame;

  // Card frame
  ctx.save();
  drawRoundedRect(ctx, qx, qy, qw, qh, 18);
  ctx.fillStyle = "rgba(8, 16, 24, 0.94)";
  ctx.fill();
  ctx.lineWidth = solved && run.rank === 1 ? 3 : 2;
  ctx.strokeStyle = solved ? meta.color : "rgba(158, 178, 196, 0.22)";
  ctx.stroke();

  // Quadrant header strip
  const headH = 50;
  ctx.fillStyle = "rgba(14, 24, 36, 0.92)";
  ctx.save();
  drawRoundedRect(ctx, qx, qy, qw, qh, 18);
  ctx.clip();
  ctx.fillRect(qx, qy, qw, headH);
  ctx.restore();

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `900 24px ${CR_FONT}`;
  ctx.fillStyle = meta.color;
  ctx.fillText(meta.label, qx + 18, qy + headH / 2);
  const labelW = ctx.measureText(meta.label).width;

  ctx.font = `600 17px ${CR_MONO}`;
  ctx.fillStyle = CR_COLORS.muted;
  ctx.fillText(meta.rule, qx + 18 + labelW + 12, qy + headH / 2);

  ctx.textAlign = "right";
  ctx.font = `700 19px ${CR_MONO}`;
  ctx.fillStyle = solved ? meta.color : CR_COLORS.ink;
  const statusTxt = solved
    ? `#${run.rank} · ${run.visitedOrder.length} st`
    : `${steps} st`;
  ctx.fillText(statusTxt, qx + qw - 16, qy + headH / 2);

  // Maze grid bounds inside quadrant
  const padX = 16;
  const padY = 14;
  const availW = qw - padX * 2;
  const availH = qh - headH - padY * 2;
  const cell = Math.floor(Math.min(availW / trace.cols, availH / trace.rows));
  const mazeW = cell * trace.cols;
  const mazeH = cell * trace.rows;
  const ox = qx + Math.floor((qw - mazeW) / 2);
  const oy = qy + headH + Math.floor((qh - headH - mazeH) / 2);

  // Maze background
  ctx.fillStyle = "#04090f";
  ctx.fillRect(ox, oy, mazeW, mazeH);

  // Visited cells with recency glow
  const visCount = frame < START_DELAY_FRAMES ? 1 : steps;
  for (let i = 0; i < visCount; i++) {
    const idx = run.visitedOrder[i];
    const cx = idx % trace.cols;
    const cy = Math.floor(idx / trace.cols);
    const recency = visCount > 1 ? i / (visCount - 1) : 1;
    ctx.fillStyle = meta.fillRgba;
    ctx.globalAlpha = 0.42 + 0.58 * recency;
    ctx.fillRect(ox + cx * cell + 1, oy + cy * cell + 1, cell - 2, cell - 2);
  }
  ctx.globalAlpha = 1;

  // Solved path trace animation
  if (solved) {
    const sinceSolve = (frame - run.solveFrame) / VIDEO.fps;
    const pathFrac = clamp01(sinceSolve / 0.85);
    const pathLen = Math.max(2, Math.round(run.path.length * pathFrac));
    ctx.beginPath();
    for (let i = 0; i < pathLen; i++) {
      const idx = run.path[i];
      const px = ox + (idx % trace.cols + 0.5) * cell;
      const py = oy + (Math.floor(idx / trace.cols) + 0.5) * cell;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(4, cell * 0.34);
    ctx.strokeStyle = meta.color;
    ctx.shadowColor = meta.color;
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // Crisp architectural maze walls
  ctx.strokeStyle = "rgba(186, 208, 228, 0.52)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.rect(ox, oy, mazeW, mazeH);
  for (let y = 0; y < trace.rows; y++) {
    for (let x = 0; x < trace.cols; x++) {
      const mask = trace.walls[cellIndex(x, y)];
      const x0 = ox + x * cell;
      const y0 = oy + y * cell;
      if (!(mask & E_BIT) && x < trace.cols - 1) {
        ctx.moveTo(x0 + cell, y0);
        ctx.lineTo(x0 + cell, y0 + cell);
      }
      if (!(mask & S_BIT) && y < trace.rows - 1) {
        ctx.moveTo(x0, y0 + cell);
        ctx.lineTo(x0 + cell, y0 + cell);
      }
    }
  }
  ctx.stroke();

  // Start & Goal markers
  const sx = ox + (trace.startIdx % trace.cols + 0.5) * cell;
  const sy = oy + (Math.floor(trace.startIdx / trace.cols) + 0.5) * cell;
  const gx = ox + (trace.goalIdx % trace.cols + 0.5) * cell;
  const gy = oy + (Math.floor(trace.goalIdx / trace.cols) + 0.5) * cell;

  ctx.beginPath();
  ctx.arc(sx, sy, cell * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  const pulse = 0.5 + 0.5 * Math.sin(frame * 0.16);
  ctx.beginPath();
  ctx.arc(gx, gy, cell * (0.34 + 0.1 * pulse), 0, Math.PI * 2);
  ctx.fillStyle = CR_COLORS.lime;
  ctx.shadowColor = CR_COLORS.lime;
  ctx.shadowBlur = 12;
  ctx.fill();
  ctx.shadowBlur = 0;

  // Active search probe head
  const headIdx = run.visitedOrder[visCount - 1];
  const hx = ox + (headIdx % trace.cols + 0.5) * cell;
  const hy = oy + (Math.floor(headIdx / trace.cols) + 0.5) * cell;
  ctx.beginPath();
  ctx.arc(hx, hy, cell * 0.38, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = meta.color;
  ctx.shadowBlur = 16;
  ctx.fill();
  ctx.shadowBlur = 0;

  // Path optimality stamp once solved
  if (solved) {
    const len = run.path.length - 1;
    const isOptimal = len === trace.optimalPathLen;
    const badgeW = 196;
    const badgeH = 30;
    const bx = qx + qw - badgeW - 14;
    const by = qy + qh - badgeH - 12;
    drawRoundedRect(ctx, bx, by, badgeW, badgeH, 10);
    ctx.fillStyle = "rgba(4, 10, 16, 0.92)";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = meta.color;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `700 15px ${CR_MONO}`;
    ctx.fillStyle = meta.color;
    ctx.fillText(`PATH ${len} · ${isOptimal ? "OPTIMAL" : `+${len - trace.optimalPathLen}`}`, bx + badgeW / 2, by + badgeH / 2);
  }

  ctx.restore();
  return { steps: visCount, solved };
}

export function paintAlgoRace(ctx: CanvasRenderingContext2D, trace: AlgoRaceTrace, frame: number): void {
  paintCodeReelBackdrop(ctx, frame, "56, 189, 248");
  paintCodeReelHeader(
    ctx,
    ALGO_RACE_SPEC.questionPrefix,
    ALGO_RACE_SPEC.questionHighlight,
    ALGO_RACE_SPEC.ruleLine,
  );

  // Top telemetry bar (live progress + optimal path counter)
  const hudY = CODE_REEL_LAYOUT.hudTop + 36;
  const cx = CODE_REEL_LAYOUT.centerX;
  const winnerMeta = ALGOS.find((a) => a.id === trace.winnerId)!;

  ctx.save();
  drawRoundedRect(ctx, 60, CODE_REEL_LAYOUT.hudTop + 6, 960, 68, 18);
  ctx.fillStyle = "rgba(8, 16, 24, 0.9)";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = CR_COLORS.border;
  ctx.stroke();

  const colW = 960 / 4;
  ctx.textBaseline = "middle";
  for (let i = 0; i < ALGOS.length; i++) {
    const meta = ALGOS[i];
    const run = trace.runs[meta.id];
    const elapsedSec = Math.max(0, (frame - START_DELAY_FRAMES) / VIDEO.fps);
    const steps = Math.min(run.visitedOrder.length, Math.max(1, Math.floor(elapsedSec * trace.stepsPerSecond)));
    const solved = frame >= run.solveFrame;
    const mx = 60 + colW * i + colW / 2;

    ctx.textAlign = "center";
    ctx.font = `800 18px ${CR_FONT}`;
    ctx.fillStyle = meta.color;
    ctx.fillText(meta.label, mx, hudY - 11);

    ctx.font = `700 20px ${CR_MONO}`;
    ctx.fillStyle = solved ? meta.color : CR_COLORS.ink;
    ctx.fillText(solved ? `SOLVED #${run.rank}` : `${steps} cells`, mx, hudY + 15);
  }
  ctx.restore();

  // 2x2 Maze Quadrants
  const gap = 20;
  const quadW = (960 - gap) / 2;
  const quadH = (CODE_REEL_LAYOUT.stageBottom - CODE_REEL_LAYOUT.stageTop - gap) / 2;

  for (const meta of ALGOS) {
    const qx = CODE_REEL_LAYOUT.stageLeft + meta.quadCol * (quadW + gap);
    const qy = CODE_REEL_LAYOUT.stageTop + meta.quadRow * (quadH + gap);
    paintQuadrant(ctx, trace, meta, frame, qx, qy, quadW, quadH);
  }

  // Highlight whichever algorithm is currently solving or cycling through frontier checks
  let activeLine = 0;
  let activeColor: string = CR_COLORS.lime;
  let badge = `OPTIMAL PATH = ${trace.optimalPathLen} · SEED ${MAZE_SEED}`;
  if (frame >= trace.firstSolveFrame) {
    activeLine = 5;
    activeColor = winnerMeta.color;
    badge = `${winnerMeta.label} FIRST IN ${trace.runs[trace.winnerId].visitedOrder.length} STEPS`;
  } else if (frame >= START_DELAY_FRAMES) {
    const cycle = Math.floor((frame - START_DELAY_FRAMES) / 24) % 4;
    activeLine = ALGOS[cycle].codeLine;
    activeColor = ALGOS[cycle].color;
    badge = `ACTIVE: ${ALGOS[cycle].label} (${ALGOS[cycle].rule})`;
  }

  paintLiveCodeCard(ctx, {
    sourcePath: ALGO_RACE_SPEC.sourcePath,
    lines: CODE_LINES,
    activeLine,
    activeColor,
    liveBadge: badge,
  });

  if (frame >= trace.lastSolveFrame) {
    const p = (frame - trace.lastSolveFrame) / 24;
    const winRun = trace.runs[trace.winnerId];
    paintPayoffBanner(
      ctx,
      `${winnerMeta.label} WINS THE MAZE`,
      `${winRun.visitedOrder.length} cells explored · path length ${winRun.path.length - 1} (optimal ${trace.optimalPathLen})`,
      winnerMeta.color,
      p,
    );
  } else if (frame >= trace.firstSolveFrame) {
    // Small top-center live winner callout while others finish
    const winRun = trace.runs[trace.winnerId];
    ctx.save();
    const bw = 396;
    const bh = 32;
    drawRoundedRect(ctx, cx - bw / 2, CODE_REEL_LAYOUT.stageTop + quadH - bh / 2 + gap / 2, bw, bh, 16);
    ctx.fillStyle = "rgba(4, 10, 16, 0.96)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = winnerMeta.color;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `800 17px ${CR_MONO}`;
    ctx.fillStyle = winnerMeta.color;
    ctx.fillText(`#1 ${winnerMeta.label} SOLVED (${winRun.visitedOrder.length} CELLS)`, cx, CODE_REEL_LAYOUT.stageTop + quadH + gap / 2);
    ctx.restore();
  }
}

const PENTATONIC = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];

export function synthesizeAlgoRaceAudio(trace: AlgoRaceTrace): CodeReelAudioResult {
  const buf = createStereoCanvas(trace.totalFrames);
  const maxDist = GRID_COLS + GRID_ROWS - 2;

  for (const meta of ALGOS) {
    const run = trace.runs[meta.id];
    let lastSoundSec = -1;
    const minInterval = 0.095;
    for (let i = 0; i < run.visitedOrder.length; i++) {
      const tSec = START_DELAY_FRAMES / VIDEO.fps + i / trace.stepsPerSecond;
      if (tSec - lastSoundSec < minInterval) continue;
      lastSoundSec = tSec;
      const d = manhattan(run.visitedOrder[i], trace.goalIdx);
      const closeness = clamp01(1 - d / maxDist);
      const noteIdx = Math.min(PENTATONIC.length - 1, Math.floor(closeness * PENTATONIC.length));
      const freq = PENTATONIC[noteIdx] * (meta.id === "astar" ? 1.0 : meta.id === "bfs" ? 0.75 : meta.id === "greedy" ? 1.25 : 0.5);
      addBellPing(buf, tSec, freq, 0.085, meta.pan, 0.16);
    }

    // Triumphant chime on solve
    const solveSec = run.solveFrame / VIDEO.fps;
    addMechanicalTick(buf, solveSec, 1180, 0.18, meta.pan);
    const chord =
      run.rank === 1
        ? [523.25, 659.25, 783.99, 1046.5]
        : [392.0, 493.88, 587.33];
    addPayoffChord(buf, solveSec, chord, run.rank === 1 ? 0.28 : 0.16, run.rank === 1 ? 1.8 : 0.9);
  }

  return finalizeCodeReelWav(buf);
}

export const ALGO_RACE_REEL: CodeReelModule<AlgoRaceTrace> = {
  spec: ALGO_RACE_SPEC,
  simulate: simulateAlgoRace,
  paint: paintAlgoRace,
  synthesizeAudio: synthesizeAlgoRaceAudio,
};
