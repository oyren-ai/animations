import { VIDEO } from "../../src/settings.ts";
import { OYREN_END_CARD_FRAMES } from "../../src/brand/OyrenBrand.tsx";

export const MATERIAL_SCENE_FRAMES = 15 * VIDEO.fps;
export const MATERIAL_TOTAL_FRAMES =
  MATERIAL_SCENE_FRAMES + OYREN_END_CARD_FRAMES;
export const RELEASE = 1.12;
export const RATE = 0.138;
const STEP = 1 / 1200;
export const RADIUS = 0.145;
export const DROP_HEIGHT = 1.2; // clearance under every ball at release, metres
export const GATE = { x: 1.47, width: 0.055, height: 0.65 };
const G = 9.81;
const SPEED = 1.65;
export const materials = [
  {
    name: "Rubber",
    color: "#ff894f",
    light: "#ffc182",
    dark: "#70311e",
    e: 0.9,
    contact: 0.105,
    squash: 0.37,
    mass: 1,
  },
  {
    name: "Putty",
    color: "#ac86ff",
    light: "#e8c4ff",
    dark: "#49305f",
    e: 0.2,
    contact: 0.205,
    squash: 0.63,
    mass: 1,
  },
  {
    name: "Wood",
    color: "#f0c365",
    light: "#f7dca0",
    dark: "#79532f",
    e: 0.56,
    contact: 0.035,
    squash: 0.07,
    mass: 1,
  },
] as const;
export type MaterialId = 0 | 1 | 2;
type HitType = "floor" | "gate" | "clear";
export interface Impact {
  kind: HitType;
  t: number;
  id: MaterialId;
  speed: number;
  x: number;
  y: number;
}
export interface Point {
  t: number;
  x: number;
  y: number;
  stretch: number;
  angle: number;
  result: "clear" | "stopped" | null;
}
export interface DropTrace {
  samples: Point[][];
  impacts: Impact[];
  peak: number[];
}
export function sceneTime(frame: number) {
  return Math.max(0, (frame / VIDEO.fps - RELEASE) * RATE);
}
export function frameAtTime(time: number) {
  return Math.round((RELEASE + time / RATE) * VIDEO.fps);
}

let cached: DropTrace | undefined;
export function simulateMaterialDrop(): DropTrace {
  if (cached) return cached;
  const impacts: Impact[] = [];
  const peaks: number[] = [];
  const samples = materials.map((m, i) => {
    const id = i as MaterialId;
    let x = 0,
      y = DROP_HEIGHT + RADIUS,
      vx = SPEED,
      vy = 0,
      angle = 0,
      omega = SPEED / RADIUS;
    let age = 0,
      incoming = 0,
      mode: "flight" | "contact" | "roll" = "flight";
    let stretch = 1,
      result: Point["result"] = null,
      hits = 0,
      peak = 0;
    const points: Point[] = [];
    for (
      let step = 0;
      step <= Math.ceil((sceneTime(MATERIAL_SCENE_FRAMES) * 1) / STEP) + 1;
      step++
    ) {
      const t = step * STEP;
      points.push({ t, x, y, angle, stretch, result });
      x += vx * STEP;
      angle += omega * STEP;
      if (mode === "flight") {
        y += vy * STEP - 0.5 * G * STEP * STEP;
        vy -= G * STEP;
        if (y <= RADIUS && vy < 0) {
          y = RADIUS;
          incoming = -vy;
          vy = 0;
          age = 0;
          hits++;
          if (incoming > 0.2)
            impacts.push({
              kind: "floor",
              t: t + STEP,
              id,
              speed: incoming,
              x,
              y: 0,
            });
          if (incoming < 0.32) {
            mode = "roll";
            stretch = 1;
          } else {
            mode = "contact";
          }
        } else if (hits === 1) peak = Math.max(peak, y - RADIUS);
      } else if (mode === "contact") {
        age += STEP;
        const u = Math.min(1, age / m.contact);
        stretch =
          1 -
          m.squash *
            Math.min(1, incoming / Math.sqrt(2 * G * DROP_HEIGHT)) *
            Math.sin(Math.PI * u);
        y = RADIUS * stretch; // the contact patch stays on the floor
        vx *= Math.exp(-0.38 * STEP);
        if (u === 1) {
          mode = "flight";
          stretch = 1;
          y = RADIUS;
          vy = m.e * incoming;
          omega = vx / RADIUS;
        }
      } else {
        vx *= Math.exp(-1.8 * STEP);
        omega = vx / RADIUS;
      }
      const horizontalRadius = RADIUS / Math.sqrt(stretch);
      const dy = Math.max(0, y - GATE.height);
      const dx = Math.max(0, GATE.x - x, x - GATE.x - GATE.width);
      const verticalRadius = RADIUS * stretch;
      if (
        result === null &&
        (dx * dx) / (horizontalRadius * horizontalRadius) +
          (dy * dy) / (verticalRadius * verticalRadius) <=
          1
      ) {
        x =
          GATE.x -
          horizontalRadius *
            Math.sqrt(
              Math.max(0, 1 - (dy * dy) / (verticalRadius * verticalRadius)),
            );
        impacts.push({
          kind: "gate",
          t: t + STEP,
          id,
          speed: vx,
          x: GATE.x,
          y,
        });
        result = "stopped";
        vx *= -0.22;
        omega *= -0.22;
      }
      if (result === null && x - horizontalRadius > GATE.x + GATE.width) {
        result = "clear";
        impacts.push({ kind: "clear", t: t + STEP, id, speed: vx, x, y });
      }
    }
    if (points[points.length - 1].result === null)
      throw new Error("Incomplete material run.");
    peaks.push(peak);
    return points;
  });
  impacts.sort((a, b) => a.t - b.t);
  return (cached = { samples, impacts, peak: peaks });
}
export function pointAt(trace: DropTrace, id: number, time: number) {
  const points = trace.samples[id];
  return points[
    Math.min(points.length - 1, Math.max(0, Math.round(time / STEP)))
  ];
}
