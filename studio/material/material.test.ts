import test from "node:test";
import assert from "node:assert/strict";
import {
  simulateMaterialDrop,
  materials,
  DROP_HEIGHT,
  RADIUS,
  GATE,
  frameAtTime,
} from "./sim.ts";

test("the three equal-height launches obey the first-rebound height equation", () => {
  const trace = simulateMaterialDrop();
  for (let id = 0; id < materials.length; id++) {
    const m = materials[id],
      path = trace.samples[id];
    assert.equal(m.mass, materials[0].mass);
    assert.equal(path[0].y, DROP_HEIGHT + RADIUS);
    assert.equal(path[0].x, 0);
    assert.ok(
      Math.abs((path[1].x - path[0].x) / (path[1].t - path[0].t) - 1.65) <
        1e-12,
    );
    assert.ok(Math.abs(trace.peak[id] - m.e * m.e * DROP_HEIGHT) < 0.003);
    const hit = trace.impacts.find((e) => e.kind === "floor" && e.id === id)!;
    assert.ok(Math.abs(hit.t - Math.sqrt((2 * DROP_HEIGHT) / 9.81)) < 0.001);
    assert.ok(path.every((q) => q.y + 1e-8 >= q.stretch * RADIUS));
  }
});
test("the actual trajectories produce exactly two blocked balls and one clearance", () => {
  const trace = simulateMaterialDrop();
  for (const [id, kind, frame] of [
    [2, "gate", 418],
    [1, "gate", 424],
    [0, "clear", 516],
  ] as const) {
    const e = trace.impacts.find((hit) => hit.id === id && hit.kind === kind)!;
    assert.ok(e);
    assert.equal(frameAtTime(e.t), frame);
  }
  assert.ok(
    trace.samples[0]
      .filter(
        (p) => p.x >= GATE.x - RADIUS && p.x <= GATE.x + GATE.width + RADIUS,
      )
      .every((p) => p.y - RADIUS > GATE.height),
  );
});
