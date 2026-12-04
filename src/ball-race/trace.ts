/**
 * The recorded race: what the physics produced, sample by sample, and nothing else. The painter, the camera,
 * the lead logic and the soundtrack all read this; none of them can change it. Units are pixels and seconds
 * (seconds after the gate opens), y pointing down.
 */

/** Physics steps at 120 Hz; positions are kept at 60 Hz. */
export const SIM_HZ = 120;
export const SAMPLE_HZ = 60;

export interface ContactEvent {
  /** Seconds after the gate opens. */
  readonly t: number;
  readonly racer: number;
  /** The other ball in a ball-ball contact, else -1. */
  readonly other: number;
  /** Index into course.obstacles, or -1 for a ball-ball contact. */
  readonly obstacle: number;
  /** Speed at which the two surfaces approached along the contact normal, px/s. */
  readonly speed: number;
  /** Unit vector from the ball centre towards the contact point. */
  readonly nx: number;
  readonly ny: number;
}

export interface FinishEvent {
  readonly racer: number;
  /** Seconds after the gate opens at which the ball's leading edge crossed the finish line (interpolated). */
  readonly t: number;
}

export interface RaceTrace {
  readonly seed: number;
  readonly sampleHz: number;
  /** Racer index in each gate slot, left to right. */
  readonly slots: readonly number[];
  readonly samples: number;
  readonly x: readonly Float32Array[];
  readonly y: readonly Float32Array[];
  readonly a: readonly Float32Array[];
  readonly contacts: readonly ContactEvent[];
  /** In crossing order. */
  readonly finishes: readonly FinishEvent[];
  /** Racers that never crossed the line within the time limit. */
  readonly dnf: readonly number[];
}

export function racerCount(trace: RaceTrace): number {
  return trace.x.length;
}

/** Linear interpolation of a per-sample series at time t (seconds after the gate), clamped to the record. */
export function sampleAt(series: Float32Array, t: number, hz: number): number {
  const f = Math.max(0, Math.min(series.length - 1, t * hz));
  const i = Math.floor(f);
  const j = Math.min(series.length - 1, i + 1);
  const u = f - i;
  return series[i] + (series[j] - series[i]) * u;
}

/** Angle interpolation (the recorded angle is continuous, never wrapped). */
export const angleAt = sampleAt;

export function traceDuration(trace: RaceTrace): number {
  return (trace.samples - 1) / trace.sampleHz;
}

const round = (v: number, k: number) => Math.round(v * k) / k;

/** Compact JSON: positions to 0.1 px, angles to 0.001 rad, contact speeds to 1 px/s. */
export function traceToJson(trace: RaceTrace): string {
  return JSON.stringify({
    seed: trace.seed,
    sampleHz: trace.sampleHz,
    slots: trace.slots,
    samples: trace.samples,
    x: trace.x.map((s) => Array.from(s, (v) => round(v, 10))),
    y: trace.y.map((s) => Array.from(s, (v) => round(v, 10))),
    a: trace.a.map((s) => Array.from(s, (v) => round(v, 1000))),
    contacts: trace.contacts.map((c) => [round(c.t, 10000), c.racer, c.other, c.obstacle, Math.round(c.speed), round(c.nx, 1000), round(c.ny, 1000)]),
    finishes: trace.finishes.map((f) => [f.racer, round(f.t, 100000)]),
    dnf: trace.dnf,
  });
}

export function traceFromJson(text: string): RaceTrace {
  const o = JSON.parse(text) as {
    seed: number;
    sampleHz: number;
    slots: number[];
    samples: number;
    x: number[][];
    y: number[][];
    a: number[][];
    contacts: [number, number, number, number, number, number, number][];
    finishes: [number, number][];
    dnf: number[];
  };
  return {
    seed: o.seed,
    sampleHz: o.sampleHz,
    slots: o.slots,
    samples: o.samples,
    x: o.x.map((s) => Float32Array.from(s)),
    y: o.y.map((s) => Float32Array.from(s)),
    a: o.a.map((s) => Float32Array.from(s)),
    contacts: o.contacts.map(([t, racer, other, obstacle, speed, nx, ny]) => ({ t, racer, other, obstacle, speed, nx, ny })),
    finishes: o.finishes.map(([racer, t]) => ({ racer, t })),
    dnf: o.dnf,
  };
}
