/**
 * The race itself: planck.js (a MIT port of Box2D) steps the course at 120 Hz with six real rigid balls.
 * Nothing is steered. The seed only decides the start: which ball sits in which gate slot and a small
 * sideways offset in its slot. Everything after the gate opens is the physics.
 *
 * Node-only (the composition reads the recorded trace and never imports planck).
 */
import { Box, Circle, Settings, World, type Body, type Contact, type Fixture } from "planck";
import { mulberry32 } from "../shared/prng.ts";
import {
  BALL_R,
  buildCourse,
  gateSlots,
  type Course,
  type Obstacle,
} from "./course.ts";
import { SAMPLE_HZ, SIM_HZ, type ContactEvent, type FinishEvent, type RaceTrace } from "./trace.ts";

/** Pixels per metre: the course is about 10 m wide, the balls 0.68 m across. */
export const PX_PER_M = 100;

export interface PhysicsTuning {
  /** m/s^2 */
  readonly gravity: number;
  readonly ballRestitution: number;
  readonly ballFriction: number;
  readonly airDamping: number;
  readonly gooDamping: number;
  readonly bumperRestitution: number;
  readonly trampRestitution: number;
  /** Largest sideways offset of a ball inside its gate slot, px. */
  readonly jitter: number;
}

export const DEFAULT_PHYSICS: PhysicsTuning = {
  gravity: 13,
  ballRestitution: 0.62,
  ballFriction: 0.12,
  airDamping: 0.12,
  gooDamping: 5.5,
  bumperRestitution: 1.12,
  trampRestitution: 1.08,
  jitter: 36,
};

/** Keep simulating this long after the last finisher (the basin still moves on screen). */
const TAIL_SECONDS = 12;
const MAX_SECONDS = 150;
/** Contacts slower than this are not recorded (resting and rolling contacts). */
const MIN_CONTACT_SPEED = 25;

interface Material {
  readonly friction: number;
  readonly restitution: number;
}

function materialOf(o: Obstacle, p: PhysicsTuning): Material {
  switch (o.kind) {
    case "peg":
    case "bump":
      return { friction: 0.1, restitution: 0.5 };
    case "bumper":
      return { friction: 0.0, restitution: p.bumperRestitution };
    case "paddle":
      return { friction: 0.3, restitution: 0.4 };
    case "tramp":
      return { friction: 0.2, restitution: p.trampRestitution };
    default:
      return { friction: 0.25, restitution: 0.2 };
  }
}

const m = (px: number) => px / PX_PER_M;

/** Gate order and offsets for a seed: a Fisher-Yates shuffle of the racers, then one offset per slot. */
export function startOf(seed: number, n: number, jitter: number): { slots: number[]; offsets: number[] } {
  const rnd = mulberry32(seed);
  const slots = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  const offsets = slots.map(() => (rnd() * 2 - 1) * jitter);
  return { slots, offsets };
}

type Tag = { readonly type: "ball"; readonly racer: number } | { readonly type: "obstacle"; readonly id: number };

export interface SimOptions {
  readonly course?: Course;
  readonly physics?: PhysicsTuning;
  readonly racers?: number;
  /** Stop as soon as this many balls have finished (the seed search does not need the tail). */
  readonly stopAfterFinishers?: number;
}

export function simulateRace(seed: number, opts: SimOptions = {}): RaceTrace {
  const course = opts.course ?? buildCourse();
  const p = opts.physics ?? DEFAULT_PHYSICS;
  const n = opts.racers ?? 6;
  const stopAfter = opts.stopAfterFinishers ?? n;

  // Box2D keeps its tuning in globals: set the ones we rely on every time.
  Settings.velocityThreshold = 0.5;

  const world = new World({ gravity: { x: 0, y: p.gravity }, allowSleep: false });
  const ground = world.createBody({ type: "static" });

  course.obstacles.forEach((o, id) => {
    const mat = materialOf(o, p);
    const userData: Tag = { type: "obstacle", id };
    if (o.kind === "paddle") {
      const body = world.createBody({ type: "kinematic", position: { x: m(o.x), y: m(o.y) }, angle: o.phase });
      body.createFixture({ shape: new Box(m(o.len / 2), m(o.t / 2)), ...mat, userData });
      body.setAngularVelocity(o.omega);
    } else if ("r" in o) {
      ground.createFixture({ shape: new Circle({ x: m(o.x), y: m(o.y) }, m(o.r)), ...mat, userData });
    } else {
      const dx = o.x2 - o.x1;
      const dy = o.y2 - o.y1;
      const len = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      const c = { x: m((o.x1 + o.x2) / 2), y: m((o.y1 + o.y2) / 2) };
      ground.createFixture({ shape: new Box(m(len / 2 + o.t / 2), m(o.t / 2), c, angle), ...mat, userData });
    }
  });

  const { slots, offsets } = startOf(seed, n, p.jitter);
  const slotX = gateSlots(n);
  const balls: Body[] = new Array(n);
  slots.forEach((racer, k) => {
    const body = world.createBody({
      type: "dynamic",
      position: { x: m(slotX[k] + offsets[k]), y: m(course.startY) },
      linearDamping: p.airDamping,
      angularDamping: 0.3,
      allowSleep: false,
    });
    body.createFixture({
      shape: new Circle(m(BALL_R)),
      density: 1,
      friction: p.ballFriction,
      restitution: p.ballRestitution,
      userData: { type: "ball", racer } satisfies Tag,
    });
    balls[racer] = body;
  });

  const contacts: ContactEvent[] = [];
  let step = 0;
  const dt = 1 / SIM_HZ;
  world.on("begin-contact", (contact: Contact) => {
    const fa: Fixture = contact.getFixtureA();
    const fb: Fixture = contact.getFixtureB();
    const ta = fa.getUserData() as Tag;
    const tb = fb.getUserData() as Tag;
    const wm = contact.getWorldManifold(null);
    if (!wm || wm.pointCount < 1) return;
    const pt = wm.points[0];
    const va = fa.getBody().getLinearVelocityFromWorldPoint(pt);
    const vb = fb.getBody().getLinearVelocityFromWorldPoint(pt);
    // normal points from A to B; approaching means B moves towards A along it
    const approach = -((vb.x - va.x) * wm.normal.x + (vb.y - va.y) * wm.normal.y) * PX_PER_M;
    if (approach < MIN_CONTACT_SPEED) return;
    const t = (step + 1) * dt;
    const push = (racer: number, other: number, obstacle: number, sign: number) => {
      // from the ball centre towards the contact: for ball A that is +normal, for ball B -normal
      contacts.push({ t, racer, other, obstacle, speed: approach, nx: sign * wm.normal.x, ny: sign * wm.normal.y });
    };
    if (ta.type === "ball" && tb.type === "ball") {
      push(ta.racer, tb.racer, -1, 1);
      push(tb.racer, ta.racer, -1, -1);
    } else if (ta.type === "ball" && tb.type === "obstacle") push(ta.racer, -1, tb.id, 1);
    else if (tb.type === "ball" && ta.type === "obstacle") push(tb.racer, -1, ta.id, -1);
  });

  const maxSteps = MAX_SECONDS * SIM_HZ;
  const every = SIM_HZ / SAMPLE_HZ;
  const xs: number[][] = Array.from({ length: n }, () => []);
  const ys: number[][] = Array.from({ length: n }, () => []);
  const as: number[][] = Array.from({ length: n }, () => []);
  const record = () => {
    for (let r = 0; r < n; r++) {
      const pos = balls[r].getPosition();
      xs[r].push(pos.x * PX_PER_M);
      ys[r].push(pos.y * PX_PER_M);
      as[r].push(balls[r].getAngle());
    }
  };
  record();

  const finished: FinishEvent[] = [];
  const done = new Array<boolean>(n).fill(false);
  const lineY = course.finishY - BALL_R; // centre height at which the leading edge touches the line
  let stopAt = maxSteps;
  const prevY = balls.map((b) => b.getPosition().y * PX_PER_M);

  for (step = 0; step < stopAt; step++) {
    for (let r = 0; r < n; r++) {
      const pos = balls[r].getPosition();
      const px = pos.x * PX_PER_M;
      const py = pos.y * PX_PER_M;
      const inGoo = course.goo.some((g) => px >= g.x0 && px <= g.x1 && py >= g.y0 && py <= g.y1);
      balls[r].setLinearDamping(inGoo ? p.gooDamping : p.airDamping);
      balls[r].setAngularDamping(inGoo ? p.gooDamping : 0.3);
    }
    world.step(dt, 10, 6);
    const tNow = (step + 1) * dt;
    const newly: FinishEvent[] = [];
    for (let r = 0; r < n; r++) {
      const y = balls[r].getPosition().y * PX_PER_M;
      if (!done[r] && prevY[r] < lineY && y >= lineY) {
        const u = (lineY - prevY[r]) / (y - prevY[r]);
        newly.push({ racer: r, t: tNow - dt + u * dt });
        done[r] = true;
      }
      prevY[r] = y;
    }
    newly.sort((a, b) => a.t - b.t || a.racer - b.racer);
    finished.push(...newly);
    if ((step + 1) % every === 0) record();
    if (finished.length >= stopAfter && stopAt === maxSteps) {
      stopAt = stopAfter < n ? step + 1 : Math.min(maxSteps, step + 1 + TAIL_SECONDS * SIM_HZ);
    }
  }
  // make sure the record ends on a full sample
  if (step % every !== 0) record();

  const dnf = Array.from({ length: n }, (_, r) => r).filter((r) => !done[r]);
  return {
    seed,
    sampleHz: SAMPLE_HZ,
    slots,
    samples: xs[0].length,
    x: xs.map((s) => Float32Array.from(s)),
    y: ys.map((s) => Float32Array.from(s)),
    a: as.map((s) => Float32Array.from(s)),
    contacts,
    finishes: finished,
    dnf,
  };
}
