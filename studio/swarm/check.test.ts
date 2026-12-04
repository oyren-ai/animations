import assert from "node:assert/strict";
import test from "node:test";
import {
  END,
  FPS,
  GATE,
  H,
  N,
  R,
  RAIL,
  RULES,
  W,
  experiment,
  gap,
  simulate,
} from "./sim.ts";
import { TOTAL_FRAMES, buildWav } from "./score.ts";

test("identical starts and trajectories through the gate trigger; deterministic replay", () => {
  const { sealed, open } = experiment(),
    length = (GATE + 1) * N;
  for (const key of ["x", "y", "type"] as const)
    assert.deepEqual(
      sealed[key].subarray(0, length),
      open[key].subarray(0, length),
    );
  assert.deepEqual(
    sealed.hits.filter((e) => e.frame <= GATE),
    open.hits.filter((e) => e.frame <= GATE),
  );
  assert.deepEqual(simulate(), open);
  assert.deepEqual([...open.counts.slice(0, 3)], [12, 12, 12]);
});
test("every conversion is a legal rim contact; every frame reconciles with its events", () => {
  const { sealed, open } = experiment();
  for (const t of [sealed, open]) {
    const types = t.type.slice(0, N);
    let event = 0;
    for (let f = 0; f <= END; f++) {
      const aperture = gap(f, t === open ? GATE : Infinity);
      while (event < t.hits.length && t.hits[event].frame === f) {
        const h = t.hits[event++];
        assert.equal(types[h.id], h.loser);
        assert.equal(types[h.by], h.winner);
        assert.equal(RULES[h.winner][h.loser], 1);
        assert.ok(h.distance <= 2 * R);
        types[h.id] = h.winner;
      }
      const counts = [0, 0, 0];
      for (let id = 0; id < N; id++) {
        const k = f * N + id,
          x = t.x[k],
          y = t.y[k];
        assert.ok(x >= R && x <= W - R && y >= R && y <= H - R);
        assert.ok(
          Math.hypot(x - W / 2, Math.max(0, aperture - Math.abs(y - H / 2))) >=
            R + RAIL - 0.0001,
        );
        assert.equal(t.type[k], types[id]);
        counts[types[id]]++;
      }
      assert.deepEqual(counts, [...t.counts.slice(f * 3, f * 3 + 3)]);
    }
    assert.equal(event, t.hits.length);
  }
  assert.equal(sealed.crossings.length, 0);
  assert.ok(open.crossings.length > 0);
  for (const p of open.crossings)
    assert.ok(Math.abs(p.y - H / 2) < gap(p.frame, GATE) - RAIL);
  assert.deepEqual([...sealed.counts.slice(-3)], [36, 0, 0]);
  assert.deepEqual([...open.counts.slice(-3)], [0, 0, 36]);
});
test("score spans every frame as 48 kHz stereo PCM", () => {
  const wav = Buffer.from(buildWav());
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.readUInt16LE(22), 2);
  assert.equal(wav.readUInt32LE(24), 48000);
  assert.equal(wav.length, 44 + (TOTAL_FRAMES / FPS) * 48000 * 4);
});
