import assert from "node:assert/strict";
import test from "node:test";
import {
  CARD,
  FPS,
  H,
  N,
  R,
  TOTAL_FRAMES,
  W,
  gravity,
  simulate,
  slowStart,
  span,
  toScreen,
  toSimulation,
  trace,
} from "./sim.ts";
import { score } from "./score.ts";

test("every Tilt Swarm frame reconciles with its contacts and stays within the four walls", () => {
  const teams = trace.team.slice(0, N);
  let index = 0;
  for (let f = 0; f <= trace.finish; f++) {
    while (trace.hits[index]?.frame === f) {
      const { target, loser, winner } = trace.hits[index++];
      assert.equal(teams[target], loser);
      assert.equal(winner, (loser + 1) % 3);
      teams[target] = winner;
    }
    const tally = [0, 0, 0];
    for (let i = 0; i < N; i++) {
      const k = f * N + i;
      assert.ok(trace.x[k] >= R && trace.x[k] <= W - R);
      assert.ok(trace.y[k] >= R && trace.y[k] <= H - R);
      assert.equal(trace.team[k], teams[i]);
      tally[teams[i]]++;
    }
    assert.deepEqual(tally, [...trace.counts.subarray(3 * f, 3 * f + 3)]);
  }
  assert.equal(index, trace.hits.length);
});

test("the reference run reaches one flame and the gravity timing alone changes the winner", () => {
  const run = simulate(128, 3.2);
  assert.deepEqual([...run.counts.slice(0, 3)], [40, 40, 40]);
  const offset = 3 * 830;
  assert.deepEqual([...run.counts.slice(offset, offset + 3)], [1, 4, 115]);
  assert.equal(run.finish, 948);
  assert.equal(run.winner, 0);
  const earlier = simulate(128, 3);
  assert.deepEqual(earlier.x.slice(0, N), run.x.slice(0, N));
  assert.equal(earlier.winner, 2);
  assert.notEqual(simulate(129, 3.2).x[0], run.x[0]);
  assert.throws(() => simulate(128, 0), /turnSeconds/);
  for (let i = 0; i < 4; i++)
    assert.deepEqual(
      gravity(i * 192, 3.2),
      [
        { x: 0, y: 1 },
        { x: -1, y: 0 },
        { x: 0, y: -1 },
        { x: 1, y: 0 },
      ][i],
    );
});

test("the slow-motion pass keeps the picture, collision notes and end card in sync", () => {
  for (let f = 0; f <= trace.finish; f++)
    assert.equal(toSimulation(toScreen(f)), f);
  assert.equal(toScreen(slowStart + span) - slowStart, 3 * span);
  assert.ok(CARD > toScreen(trace.finish));
  assert.equal(TOTAL_FRAMES - CARD, 3 * FPS);
  const wav = score();
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  assert.equal(view.getUint16(22, true), 2);
  assert.equal(
    view.getUint32(40, true),
    Math.round((TOTAL_FRAMES * view.getUint32(28, true)) / FPS),
  );
});
