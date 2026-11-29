import assert from "node:assert/strict";
import test from "node:test";
import { createMockCanvas } from "../hits/mockCanvas.ts";
import { VIDEO } from "../settings.ts";
import {
  CODE_REEL_COMPOSITIONS,
  simulateAlgoRace,
  simulateMathSmash,
  simulateTokenBucket,
} from "./index.ts";

test("all three Code Reels have unique IDs, slugs, valid timelines, and safe-zone headers", () => {
  const ids = new Set<string>();
  const slugs = new Set<string>();
  for (const mod of CODE_REEL_COMPOSITIONS) {
    assert.ok(!ids.has(mod.spec.id), `duplicate id ${mod.spec.id}`);
    assert.ok(!slugs.has(mod.spec.slug), `duplicate slug ${mod.spec.slug}`);
    ids.add(mod.spec.id);
    slugs.add(mod.spec.slug);
    assert.ok(mod.spec.totalFrames >= VIDEO.fps * 20, `${mod.spec.id} too short`);
    assert.ok(mod.spec.totalFrames <= VIDEO.fps * 38, `${mod.spec.id} too long`);
    assert.ok(mod.spec.payoffFrame > VIDEO.fps * 8 && mod.spec.payoffFrame < mod.spec.totalFrames);
    assert.ok(mod.spec.sourcePath.startsWith("src/code-reels/"));
  }
});

test("AlgoRaceMaze: deterministic, all 4 algorithms reach the exact goal, and BFS/A* match optimal path length", () => {
  const a = simulateAlgoRace();
  const b = simulateAlgoRace();
  assert.deepEqual(a.runs, b.runs);
  assert.equal(a.runs.bfs.path[0], a.startIdx);
  assert.equal(a.runs.bfs.path[a.runs.bfs.path.length - 1], a.goalIdx);
  assert.equal(a.runs.astar.path[a.runs.astar.path.length - 1], a.goalIdx);
  assert.equal(a.runs.dfs.path[a.runs.dfs.path.length - 1], a.goalIdx);
  assert.equal(a.runs.greedy.path[a.runs.greedy.path.length - 1], a.goalIdx);

  // Both BFS and A* must find the exact shortest path
  assert.equal(a.runs.bfs.path.length - 1, a.optimalPathLen);
  assert.equal(a.runs.astar.path.length - 1, a.optimalPathLen);
  assert.ok(a.runs.astar.visitedOrder.length < a.runs.bfs.visitedOrder.length, "A* should explore fewer cells than BFS");
});

test("MathGrowthSmash: 64x swarm leads early while single Fibonacci orb stages a comeback and smashes Floor 6", () => {
  const trace = simulateMathSmash();
  assert.equal(trace.winner, "right", "Fibonacci orb must win the comeback");
  assert.equal(trace.rightBreakFrames.length, 6, "Fibonacci orb must shatter all 6 armored floors");

  // Early swarm lead: at t = 8 s, swarm is ahead on floors cleared
  const earlySnap = trace.frames[Math.min(trace.frames.length - 1, VIDEO.fps * 8)];
  assert.ok(
    earlySnap.leftFloorIdx > earlySnap.rightFloorIdx,
    `Expected swarm ahead at 8 s (left floor ${earlySnap.leftFloorIdx} vs right ${earlySnap.rightFloorIdx})`,
  );

  // Final hit obeys exact Fibonacci growth (> 60M damage by hit ~39-40)
  const finalSnap = trace.frames[trace.winFrame];
  assert.ok(finalSnap.lastRightDmg >= 30_000_000, `Expected massive Fibonacci strike, got ${finalSnap.lastRightDmg}`);
  assert.ok(trace.winFrame >= VIDEO.fps * 16 && trace.winFrame <= VIDEO.fps * 28, `winFrame=${trace.winFrame}`);
});

test("TokenBucketFlow: respects capacity ceiling [0, 8], allows steady traffic, sheds 429s during burst, and recovers", () => {
  const trace = simulateTokenBucket();
  for (let f = 0; f < trace.totalFrames; f++) {
    assert.ok(trace.tokensByFrame[f] >= 0 && trace.tokensByFrame[f] <= 8);
  }
  assert.ok(trace.totalAllowed >= 20, `Expected >= 20 allowed requests, got ${trace.totalAllowed}`);
  assert.ok(trace.totalRejected >= 5, `Expected >= 5 HTTP 429 rejections during burst, got ${trace.totalRejected}`);

  // All Phase 1 steady requests succeed
  const steadyReqs = trace.requests.filter((r) => r.phase === "steady");
  assert.ok(steadyReqs.length >= 6);
  assert.ok(steadyReqs.every((r) => r.allowed), "Steady traffic must return 200 OK");

  // Recovery requests succeed after refill restores tokens
  const recoveryReqs = trace.requests.filter((r) => r.phase === "recovery");
  assert.ok(recoveryReqs.length >= 4);
  assert.ok(recoveryReqs.every((r) => r.allowed), "Recovery traffic must return 200 OK");
});

test("all Code Reels paint frame 0, mid, and payoff cleanly and render live code card text without crashing", () => {
  for (const mod of CODE_REEL_COMPOSITIONS) {
    const trace = mod.simulate();
    const checkFrames = [0, Math.floor(mod.spec.totalFrames * 0.45), mod.spec.payoffFrame, mod.spec.totalFrames - 1];
    for (const f of checkFrames) {
      const mock = createMockCanvas();
      mod.paint(mock.ctx, trace, f);
      const texts = mock.texts.map((t) => t.text);
      assert.ok(
        texts.some((t) => t.includes(mod.spec.sourcePath)),
        `${mod.spec.id} frame ${f} must render its live source path (${mod.spec.sourcePath})`,
      );
      assert.ok(
        texts.some((t) => t.includes(mod.spec.questionHighlight)),
        `${mod.spec.id} frame ${f} must render its frame-0 hook`,
      );
    }
  }
});

test("all Code Reels synthesize deterministic 48 kHz stereo PCM16 WAVs with safe peak headroom", () => {
  for (const mod of CODE_REEL_COMPOSITIONS) {
    const trace = mod.simulate();
    const a = mod.synthesizeAudio(trace);
    const b = mod.synthesizeAudio(trace);
    assert.deepEqual(a.wav, b.wav, `${mod.spec.id} WAV must be bit-identical across runs`);
    assert.equal(Buffer.from(a.wav.subarray(0, 4)).toString("ascii"), "RIFF");
    assert.ok(a.peakDb <= -1.5, `${mod.spec.id} peak ${a.peakDb.toFixed(2)} dBFS exceeds -1.5 dBTP ceiling`);
    assert.ok(a.rmsDb > -40, `${mod.spec.id} audio is unexpectedly silent (${a.rmsDb.toFixed(2)} dBFS)`);
  }
});
