/**
 * The ball race course as plain data (pixels, y pointing down), shared by the physics (sim.ts, which converts
 * to metres) and the painter. One fixed course: only the start differs between seeds.
 *
 * Gap rule used everywhere: an opening is either wider than two balls or narrower than one, except the
 * narrow gates and the funnel, which are meant to make balls queue (a two-ball arch can block them for a
 * moment until a third ball knocks it loose; seeds where a ball never finishes are rejected by the search).
 */

export const COURSE_W = 1080;
/** Inner faces of the side walls. The left rail (x < COURSE_L) holds the mini-map. */
export const COURSE_L = 64;
export const COURSE_R = 1016;
export const COURSE_CX = (COURSE_L + COURSE_R) / 2;
export const BALL_R = 34;
export const PEG_R = 9;
/** Ball centres at the moment the gate opens. */
export const START_Y = 640;

export type ObstacleKind = "peg" | "bump" | "bumper" | "shelf" | "paddle" | "tramp" | "floor" | "wall";

export interface CircleObstacle {
  readonly kind: "peg" | "bump" | "bumper";
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

/** A solid bar (a box) from (x1, y1) to (x2, y2), `t` px thick. */
export interface BarObstacle {
  readonly kind: "shelf" | "tramp" | "floor" | "wall";
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly t: number;
}

/** A bar spinning about its centre at a constant rate (kinematic): angle(t) = phase + omega * t. */
export interface PaddleObstacle {
  readonly kind: "paddle";
  readonly x: number;
  readonly y: number;
  /** Full length, px. */
  readonly len: number;
  readonly t: number;
  /** rad/s, positive = clockwise on screen (y down). */
  readonly omega: number;
  readonly phase: number;
}

export type Obstacle = CircleObstacle | BarObstacle | PaddleObstacle;

/** A slow zone: inside it a ball's velocity is damped hard (sticky goo). */
export interface GooZone {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface CourseSection {
  readonly name: string;
  /** Short label painted on the course and the mini-map ticks. */
  readonly label: string;
  readonly y0: number;
  readonly y1: number;
  /** Where the label goes: the middle of the free band above the section's first obstacle. */
  readonly labelY: number;
  /** Height of that free band, px. */
  readonly labelRoom: number;
}

export interface Course {
  readonly obstacles: readonly Obstacle[];
  readonly goo: readonly GooZone[];
  readonly sections: readonly CourseSection[];
  readonly startY: number;
  readonly finishY: number;
  /** Floor of the catch basin under the finish line. */
  readonly basinY: number;
  /** Bottom of the world (walls end here). */
  readonly bottomY: number;
}

export interface CourseTuning {
  readonly pegRowsA: number;
  readonly pegRowsB: number;
  readonly pegRowGap: number;
  /** Height the gate shelves fall over, px (steeper = faster). */
  readonly gateDrop: number;
  readonly gooH: number;
}

export const DEFAULT_TUNING: CourseTuning = { pegRowsA: 12, pegRowsB: 12, pegRowGap: 112, gateDrop: 250, gooH: 300 };

const IW = COURSE_R - COURSE_L;

/** A row of `n` pegs `s` apart, centred on the course. */
function pegRow(out: Obstacle[], y: number, n: number, s: number, r = PEG_R): void {
  const u0 = (IW - (n - 1) * s) / 2;
  for (let k = 0; k < n; k++) out.push({ kind: "peg", x: COURSE_L + u0 + k * s, y, r });
}

/** Half-round bumps on both walls, so no ball can slide down a wall untouched. */
function wallBumps(out: Obstacle[], y: number, r = 16): void {
  out.push({ kind: "bump", x: COURSE_L, y, r });
  out.push({ kind: "bump", x: COURSE_R, y, r });
}

function shelf(out: Obstacle[], x1: number, y1: number, x2: number, y2: number, t = 14): void {
  out.push({ kind: "shelf", x1, y1, x2, y2, t });
}

/** Galton-style peg field: alternating rows of 6 and 5 pegs, wall bumps on the short rows. */
function pegField(out: Obstacle[], y0: number, rows: number, gap: number, s: number): number {
  for (let i = 0; i < rows; i++) {
    const y = y0 + i * gap;
    if (i % 2 === 0) pegRow(out, y, 6, s);
    else {
      pegRow(out, y, 5, s);
      wallBumps(out, y);
    }
  }
  return y0 + (rows - 1) * gap;
}

export function buildCourse(tuning: CourseTuning = DEFAULT_TUNING): Course {
  const obs: Obstacle[] = [];
  const goo: GooZone[] = [];
  const sections: CourseSection[] = [];
  let firstOfSection = 0;
  let prevBottom = START_Y + BALL_R;
  const section = (name: string, label: string, y0: number, y1: number) => {
    const mine = obs.slice(firstOfSection);
    const top = Math.min(...mine.map((o) => extentOf(o).top));
    const bottom = Math.max(...mine.map((o) => extentOf(o).bottom));
    sections.push({ name, label, y0, y1, labelY: (prevBottom + top) / 2, labelRoom: top - prevBottom });
    prevBottom = bottom;
    firstOfSection = obs.length;
  };
  const cx = COURSE_CX;
  const paddlePair = (y: number, omega: number, phase: number, len = 300) => {
    obs.push({ kind: "paddle", x: COURSE_L + 238, y, len, t: 18, omega, phase });
    obs.push({ kind: "paddle", x: COURSE_R - 238, y, len, t: 18, omega: -omega, phase: -phase });
  };

  // 1. Peg field
  let y = START_Y + 230;
  let y0 = y - 120;
  y = pegField(obs, y, tuning.pegRowsA, tuning.pegRowGap, 150);
  section("pegs", "PEG FIELD", y0, y + 80);

  // 2. Spinning paddles: counter-rotating pairs around one big centre paddle, pegs in between
  y += 300;
  y0 = y - 140;
  paddlePair(y, 2.1, 0.3);
  pegRow(obs, y + 210, 4, 220);
  wallBumps(obs, y + 210);
  y += 430;
  obs.push({ kind: "paddle", x: cx, y, len: 360, t: 18, omega: -1.7, phase: 1.1 });
  wallBumps(obs, y - 60);
  wallBumps(obs, y + 90);
  pegRow(obs, y + 230, 5, 190);
  y += 450;
  paddlePair(y, -2.4, 0.9);
  pegRow(obs, y + 220, 4, 220);
  wallBumps(obs, y + 220);
  section("paddles", "SPINNERS", y0, y + 300);

  // 3. Bumpers: 3-2-3 staggered rows of springy round bumpers
  y += 470;
  y0 = y - 150;
  for (let i = 0; i < 3; i++) {
    const yy = y + i * 270;
    if (i % 2 === 0) for (const u of [196, 476, 756]) obs.push({ kind: "bumper", x: COURSE_L + u, y: yy, r: 44 });
    else {
      for (const u of [336, 616]) obs.push({ kind: "bumper", x: COURSE_L + u, y: yy, r: 44 });
      wallBumps(obs, yy, 22);
    }
  }
  y += 2 * 270;
  section("bumpers", "BUMPERS", y0, y + 160);

  // 4. Narrow gates: a steep V shelf to a centre gap, then a roof that splits the field to two side gaps
  y += 440;
  y0 = y - 260;
  const gap = 104; // 1.5 balls: one at a time
  shelf(obs, COURSE_L, y - tuning.gateDrop, cx - gap / 2, y);
  shelf(obs, COURSE_R, y - tuning.gateDrop, cx + gap / 2, y);
  y += 380;
  shelf(obs, cx, y - tuning.gateDrop + 20, COURSE_L + gap, y);
  shelf(obs, cx, y - tuning.gateDrop + 20, COURSE_R - gap, y);
  pegRow(obs, y + 190, 4, 230);
  wallBumps(obs, y + 190);
  section("gates", "NARROW GATES", y0, y + 260);

  // 5. Sticky goo: patches on alternating sides, pegs in between to scatter the balls
  y += 400;
  y0 = y - 60;
  pegRow(obs, y, 5, 190);
  wallBumps(obs, y);
  y += 120;
  goo.push({ x0: COURSE_L, y0: y, x1: COURSE_L + 560, y1: y + tuning.gooH });
  y += tuning.gooH + 120;
  pegRow(obs, y, 4, 230);
  wallBumps(obs, y);
  y += 120;
  goo.push({ x0: COURSE_R - 560, y0: y, x1: COURSE_R, y1: y + tuning.gooH });
  y += tuning.gooH + 120;
  pegRow(obs, y, 5, 190);
  wallBumps(obs, y);
  section("goo", "STICKY GOO", y0, y + 60);

  // 6. Trampoline: a springy roof in the middle; balls that land on it are thrown back up, the lucky ones
  // fall past on either side
  y += 330;
  y0 = y - 230;
  pegRow(obs, y - 120, 4, 230);
  const half = 190;
  obs.push({ kind: "tramp", x1: cx - half, y1: y + 46, x2: cx, y2: y, t: 16 });
  obs.push({ kind: "tramp", x1: cx, y1: y, x2: cx + half, y2: y + 46, t: 16 });
  y += 330;
  pegRow(obs, y, 4, 230);
  wallBumps(obs, y);
  section("trampoline", "TRAMPOLINE", y0, y + 60);

  // 7. Second peg field
  y += 200;
  y0 = y - 120;
  y = pegField(obs, y, tuning.pegRowsB, tuning.pegRowGap, 150);
  section("pegs2", "PEG FIELD", y0, y + 80);

  // 8. Pinball: fast spinners between bumpers
  y += 300;
  y0 = y - 180;
  paddlePair(y, 2.3, 0.6, 260);
  y += 360;
  for (const u of [150, 476, 802]) obs.push({ kind: "bumper", x: COURSE_L + u, y, r: 40 });
  y += 330;
  obs.push({ kind: "paddle", x: cx, y, len: 340, t: 18, omega: 2.2, phase: 0.2 });
  wallBumps(obs, y - 40, 22);
  y += 260;
  pegRow(obs, y, 4, 230);
  wallBumps(obs, y);
  section("pinball", "PINBALL", y0, y + 60);

  // 9. Sticky goo again, one wide patch with a dry lane on each side
  y += 300;
  y0 = y - 120;
  pegRow(obs, y, 5, 190);
  wallBumps(obs, y);
  y += 130;
  goo.push({ x0: COURSE_L + 200, y0: y, x1: COURSE_R - 200, y1: y + tuning.gooH });
  y += tuning.gooH + 130;
  pegRow(obs, y, 4, 230);
  wallBumps(obs, y);
  section("goo2", "STICKY GOO", y0, y + 60);

  // 10. Spinners again: a staggered pair over a single big paddle
  y += 320;
  y0 = y - 160;
  paddlePair(y, -2.2, 1.2, 280);
  pegRow(obs, y + 200, 4, 230);
  wallBumps(obs, y + 200);
  y += 420;
  obs.push({ kind: "paddle", x: cx, y, len: 380, t: 18, omega: 1.9, phase: 0.4 });
  wallBumps(obs, y - 50);
  wallBumps(obs, y + 100);
  y += 240;
  pegRow(obs, y, 5, 190);
  section("paddles2", "SPINNERS", y0, y + 60);

  // 11. Side trampolines: springy pads on both walls throw balls back up and inwards; the middle lane is dry
  y += 330;
  y0 = y - 230;
  pegRow(obs, y - 130, 5, 190);
  obs.push({ kind: "tramp", x1: COURSE_L, y1: y, x2: COURSE_L + 290, y2: y + 70, t: 16 });
  obs.push({ kind: "tramp", x1: COURSE_R, y1: y, x2: COURSE_R - 290, y2: y + 70, t: 16 });
  y += 330;
  pegRow(obs, y, 4, 230);
  wallBumps(obs, y);
  section("tramp2", "TRAMPOLINES", y0, y + 60);

  // 12. Funnel down to a two-ball exit, then the finish line
  y += 230;
  y0 = y - 60;
  const exit = 150;
  const funnelH = 560;
  shelf(obs, COURSE_L, y, cx - exit / 2, y + funnelH, 16);
  shelf(obs, COURSE_R, y, cx + exit / 2, y + funnelH, 16);
  y += funnelH;
  section("funnel", "FUNNEL", y0, y + 40);
  const finishY = y + 300;
  const basinY = finishY + 520;
  obs.push({ kind: "floor", x1: COURSE_L, y1: basinY + 12, x2: COURSE_R, y2: basinY + 12, t: 24 });
  section("finish", "FINISH", finishY - 40, basinY);
  const bottomY = basinY + 40;
  obs.push({ kind: "wall", x1: COURSE_L - 20, y1: -800, x2: COURSE_L - 20, y2: bottomY, t: 40 });
  obs.push({ kind: "wall", x1: COURSE_R + 20, y1: -800, x2: COURSE_R + 20, y2: bottomY, t: 40 });

  return { obstacles: obs, goo, sections, startY: START_Y, finishY, basinY, bottomY };
}

/** Vertical extent of an obstacle (a paddle sweeps a full circle). */
export function extentOf(o: Obstacle): { top: number; bottom: number } {
  if (o.kind === "paddle") return { top: o.y - o.len / 2, bottom: o.y + o.len / 2 };
  if ("r" in o) return { top: o.y - o.r, bottom: o.y + o.r };
  return { top: Math.min(o.y1, o.y2) - o.t / 2, bottom: Math.max(o.y1, o.y2) + o.t / 2 };
}

/** Paddle angle at race time `t` (seconds after the gate opens). */
export function paddleAngle(p: PaddleObstacle, t: number): number {
  return p.phase + p.omega * t;
}

/** Gate slot centres (x) for six balls, left to right. */
export function gateSlots(n: number): number[] {
  const w = IW / n;
  return Array.from({ length: n }, (_, k) => COURSE_L + (k + 0.5) * w);
}
