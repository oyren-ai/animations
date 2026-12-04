import assert from "node:assert/strict";
import test from "node:test";
import { ARENA_ROSTERS, getArenaMatch } from "./index.ts";

const fixtures = [
  {
    edition: "coding",
    seed: 35,
    firstCut: 20,
    firstOut: 563,
    finish: 862,
    winner: "Qwen Code",
  },
  {
    edition: "flags",
    seed: 16,
    firstCut: 23,
    firstOut: 346,
    finish: 940,
    winner: "Brazil",
  },
  {
    edition: "languages",
    seed: 6,
    firstCut: 24,
    firstOut: 498,
    finish: 761,
    winner: "Rust",
  },
] as const;

for (const { edition, seed, firstCut, firstOut, finish, winner } of fixtures) {
  test(`${edition} seed ${seed} conserves wires through its last rival cut`, () => {
    const match = getArenaMatch(edition);
    const start = match.frames[0];
    assert.equal(match.definition.seed, seed);
    assert.deepEqual(
      start.balls.map((b) => b.name),
      ARENA_ROSTERS[edition].names,
    );
    assert.deepEqual(start.hudCounts, [14, 14, 14]);
    const live = start.stringsByOwner.map((ids) => new Set(ids));
    const cuts = match.events.filter((e) => e.kind === "cut");
    assert.equal(cuts[0].frame, firstCut);
    assert.equal(cuts.length, match.cuts);
    assert.deepEqual(
      match.events.filter((e) => e.kind === "out").map((e) => e.frame),
      [firstOut, finish],
    );

    let cursor = 0;
    for (const frame of match.frames) {
      while (match.events[cursor]?.frame === frame.frame) {
        const e = match.events[cursor++];
        assert.equal(e.frame, Math.ceil(e.step / 16));
        assert.ok(
          e.time >= (e.step - 1) / 960 - 1e-8 && e.time <= e.step / 960 + 1e-8,
        );
        if (e.kind === "cut" || e.kind === "gain") {
          const wires = live[e.owner];
          assert.equal(match.anchors[e.id].owner, e.owner);
          if (e.kind === "cut") {
            assert.notEqual(e.cutter, e.owner);
            assert.ok(live[e.cutter].size > 0);
            assert.ok(
              e.distance >= 0 && e.distance <= frame.balls[e.cutter].r + 1e-5,
            );
            // The cutter can travel at most one display frame from the contact point.
            const cutter = frame.balls[e.cutter];
            assert.ok(
              Math.hypot(cutter.x - e.x, cutter.y - e.y) <=
                cutter.r + 520 / 60 + 1e-5,
            );
            assert.ok(wires.delete(e.id), "cut must remove a live rival wire");
          } else {
            assert.equal(match.anchors[e.id].bornFrame, frame.frame);
            assert.ok(!wires.has(e.id));
            wires.add(e.id);
          }
          assert.equal(wires.size, e.remaining);
        }
      }
      for (const b of frame.balls) {
        assert.deepEqual(frame.stringsByOwner[b.id], [...live[b.id]]);
        assert.equal(frame.hudCounts[b.id], live[b.id].size);
        assert.equal(b.alive, live[b.id].size > 0);
      }
    }
    assert.equal(cursor, match.events.length);
    const end = match.events.at(-1);
    assert.ok(end?.kind === "finish");
    assert.equal(end.frame, finish);
    assert.equal(end.time, match.finishTime);
    assert.equal(end.winnerId, match.winnerId);
    assert.equal(match.finishFrame, finish);
    const survivors = match.frames[finish].balls.filter((b) => b.alive);
    assert.deepEqual(
      survivors.map((b) => b.id),
      [match.winnerId],
    );
    assert.equal(survivors[0].name, winner);
  });
}

// Identical physics across rosters lets each override replay an independent solve,
// even when the public API memoizes repeated calls for the same edition and seed.
test("each roster reproduces another roster's seed override", () => {
  for (const [i, { edition }] of fixtures.entries()) {
    const other = fixtures[(i + 1) % fixtures.length];
    const replay = getArenaMatch(edition, other.seed);
    const original = getArenaMatch(other.edition);
    assert.equal(replay.definition.seed, other.seed);
    assert.deepEqual(
      replay.frames[0].balls.map((b) => b.name),
      ARENA_ROSTERS[edition].names,
    );
    assert.notDeepEqual(replay.events, getArenaMatch(edition).events);
    assert.deepEqual(replay.events, original.events);
    assert.deepEqual(replay.anchors, original.anchors);
    assert.equal(replay.finishFrame, original.finishFrame);
  }
});
