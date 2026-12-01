import assert from "node:assert/strict";
import test from "node:test";
import { EASE_SECONDS, musicGainAt, planMusic, QUIET_GAIN, synthesizeRingEscapeAudio } from "./audio.ts";
import { computeCamera, hudState, MIN_UI_FONT_PX, storyOf } from "./paint.ts";
import {
  BALL_R,
  BALL_SPEED,
  END_CARD_FRAMES,
  GAP,
  N_RINGS,
  RING_FPS,
  RING_SEED,
  SCENE_FRAMES,
  TOTAL_FRAMES,
  escapeRuns,
  gapAngle,
  ringRadius,
  ringsLeftAt,
  simulateRings,
  wrapAngle,
} from "./sim.ts";
import { scoreTrace } from "../../scripts/ring-escape-search.ts";

const trace = simulateRings();

test("timing: 30 fps, 37 s scene plus the 3 s end card", () => {
  assert.equal(RING_FPS, 30);
  assert.equal(SCENE_FRAMES, 1110);
  assert.equal(END_CARD_FRAMES, 90);
  assert.equal(TOTAL_FRAMES, 1200);
  assert.ok(TOTAL_FRAMES / RING_FPS >= 35 && TOTAL_FRAMES / RING_FPS <= 45);
});

test("the simulation is deterministic for the chosen seed", () => {
  const again = simulateRings(RING_SEED);
  assert.equal(again.escapes.length, trace.escapes.length);
  assert.equal(again.bounces.length, trace.bounces.length);
  assert.deepEqual(Array.from(again.bx.slice(0, 50)), Array.from(trace.bx.slice(0, 50)));
  assert.equal(again.bx[SCENE_FRAMES], trace.bx[SCENE_FRAMES]);
});

test("the ball always stays inside the innermost unbroken ring, and never overlaps an arc", () => {
  for (let f = 0; f <= SCENE_FRAMES; f++) {
    const r = Math.hypot(trace.bx[f], trace.by[f]);
    const k = trace.inner[f];
    assert.ok(r <= ringRadius(k) + 1e-9, `frame ${f}: r=${r} outside ring ${k}`);
    // any alive ring the ball overlaps must have its gap at the ball
    const t = f / RING_FPS;
    for (let j = k; j < N_RINGS && ringRadius(j) < r + BALL_R - 0.05; j++) {
      const da = Math.abs(wrapAngle(Math.atan2(trace.by[f], trace.bx[f]) - gapAngle(trace, j, t)));
      assert.ok(da <= GAP / 2 + 1e-6, `frame ${f}: ball overlaps the arc of ring ${j}`);
    }
  }
});

test("escapes happen in order, one ring at a time, and only through that ring's gap", () => {
  let prevT = 0;
  trace.escapes.forEach((e, i) => {
    assert.equal(e.ring, i);
    assert.ok(e.t >= prevT);
    prevT = e.t;
    const da = Math.abs(wrapAngle(e.angle - gapAngle(trace, e.ring, e.t)));
    assert.ok(da <= GAP / 2 + 1e-6, `escape ${i} not through the gap (da=${da})`);
  });
  assert.equal(ringsLeftAt(trace, 0), N_RINGS);
  assert.equal(ringsLeftAt(trace, SCENE_FRAMES / RING_FPS), N_RINGS - trace.escapes.length);
});

test("the seed passes every rule of the search (near misses early, then a big run)", () => {
  const s = scoreTrace(trace);
  assert.ok(s.ok, JSON.stringify(s));
  const runs = escapeRuns(trace.escapes);
  const big = runs.reduce((a, b) => (b.count > a.count ? b : a));
  assert.ok(big.count >= 120);
  assert.ok(trace.minSpeed / BALL_SPEED >= 0.7 && trace.maxSpeed / BALL_SPEED <= 1.4);
});

test("camera keeps the ball on screen", () => {
  const cam = computeCamera(trace);
  for (let f = 0; f <= SCENE_FRAMES; f++) {
    const sx = 540 + trace.bx[f] * cam.zoom[f];
    assert.ok(sx > 20 && sx < 1060, `frame ${f}: ball off screen at x=${sx}`);
  }
});

test("HUD shows the real count and readable text", () => {
  const story = storyOf(trace);
  for (const f of [0, 15, 300, 744, 760, 900, SCENE_FRAMES]) {
    const h = hudState(trace, story, f);
    assert.equal(h.left, ringsLeftAt(trace, f / RING_FPS));
    assert.equal(h.counter.text, String(h.left));
    for (const t of [h.hook, h.stats, h.counter, h.counterLabel, h.caption]) {
      if (t) assert.ok(t.size >= MIN_UI_FONT_PX, `${t.text} is ${t.size}px`);
    }
  }
  assert.equal(hudState(trace, story, 0).hook.text, "can it escape all 3,000?");
});

test("volume rule: 20 % inside, full at an escape, back to 20 % after 0.6 s", () => {
  const times = [1, 5, 5.3];
  assert.equal(musicGainAt(times, 0.5), QUIET_GAIN);
  assert.ok(Math.abs(musicGainAt(times, 1.02) - 1) < 0.01);
  assert.ok(musicGainAt(times, 1.3) < 0.95 && musicGainAt(times, 1.3) > QUIET_GAIN);
  assert.equal(musicGainAt(times, 1 + EASE_SECONDS + 0.01), QUIET_GAIN);
  // a second escape inside the ease keeps it loud
  assert.ok(musicGainAt(times, 5.32) > 0.95);
  assert.ok(musicGainAt(times, 5.4) > musicGainAt([5], 5.4));
});

test("music climax lands on the biggest run, audio files are well formed", () => {
  const plan = planMusic(trace);
  const big = storyOf(trace).biggest;
  assert.ok(Math.abs(plan.climaxT - big.start) < 1e-9);
  assert.ok(plan.barSeconds >= 2.6 && plan.barSeconds <= 3.4);
  const a = synthesizeRingEscapeAudio(trace, false, SCENE_FRAMES / RING_FPS);
  assert.equal(a.wav.length, 44 + Math.round((TOTAL_FRAMES / RING_FPS) * 48000) * 4);
  assert.ok(a.peakDb <= -0.9);
});

test("the trace JSON read by the browser is exactly the Node run", async () => {
  const { traceFromJson, traceToJson } = await import("./sim.ts");
  const back = traceFromJson(traceToJson(trace));
  assert.deepEqual(Array.from(back.bx), Array.from(trace.bx));
  assert.deepEqual(Array.from(back.inner), Array.from(trace.inner));
  assert.deepEqual(back.escapes, trace.escapes);
  assert.deepEqual(back.bounces, trace.bounces);
  assert.deepEqual(Array.from(back.phi), Array.from(trace.phi));
});
