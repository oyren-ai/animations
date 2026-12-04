import assert from "node:assert/strict";
import test from "node:test";
import { createMockCanvas } from "../hits/mockCanvas.ts";
import {
  CLOSING_CAPTION,
  HIGHWAY_PERIOD,
  HOOK_LINE_1,
  HOOK_LINE_2_ACCENT,
  INIT_DIR,
  LANGTON_END_CARD_FRAMES,
  LANGTON_FPS,
  LANGTON_LAYOUT,
  LANGTON_SCENE_FRAMES,
  LANGTON_SR,
  LANGTON_TOTAL_FRAMES,
  LangtonGridCursor,
  MIN_TEXT_PX,
  cameraForFrame,
  getLangtonTrace,
  gridIndex,
  gridToScreen,
  paintLangtonAnt,
  simulateLangtonAnt,
  synthesizeLangtonAntAudio,
} from "./index.ts";

test("exact Langton's Ant transition rules match first 8 steps by hand", () => {
  const trace = getLangtonTrace();
  // Starting at (0, 0) facing South (dir=2) on an all-0 grid:
  // s=0: at (0,0) cell=0 -> turn R to W(3), flip (0,0)->1, move to (-1,0)
  // s=1: at (-1,0) cell=0 -> turn R to N(0), flip (-1,0)->1, move to (-1,-1)
  // s=2: at (-1,-1) cell=0 -> turn R to E(1), flip (-1,-1)->1, move to (0,-1)
  // s=3: at (0,-1) cell=0 -> turn R to S(2), flip (0,-1)->1, move to (0,0)
  // s=4: at (0,0) cell=1 -> turn L to E(1), flip (0,0)->0, move to (1,0)
  // s=5: at (1,0) cell=0 -> turn R to S(2), flip (1,0)->1, move to (1,1)
  const expected: Array<[number, number, number, number, number]> = [
    // [x, y, dir, prevState, litBeforeStep]
    [0, 0, INIT_DIR, 0, 0],
    [-1, 0, 3, 0, 1],
    [-1, -1, 0, 0, 2],
    [0, -1, 1, 0, 3],
    [0, 0, 2, 1, 4],
    [1, 0, 1, 0, 3],
    [1, 1, 2, 0, 4],
  ];
  for (let s = 0; s < expected.length; s++) {
    const [ex, ey, ed, ep, elit] = expected[s];
    assert.equal(trace.stepX[s], ex, `stepX[${s}]`);
    assert.equal(trace.stepY[s], ey, `stepY[${s}]`);
    assert.equal(trace.stepDir[s], ed, `stepDir[${s}]`);
    assert.equal(trace.stepPrevState[s], ep, `stepPrevState[${s}]`);
    assert.equal(trace.stepLitCount[s], elit, `stepLitCount[${s}]`);
  }
});

test("exact emergence of the real 104-step highway at step 9,977 (nothing faked)", () => {
  const trace = getLangtonTrace();
  assert.equal(trace.highwayStartStep, 9977);
  assert.equal(trace.cycleDx, 2);
  assert.equal(trace.cycleDy, -2);
  assert.equal(trace.litPerCycle, 12);
  assert.equal(trace.firstEscapeStep, 10095);

  // Verify strict 104-step periodicity from 9,977 through the entire remaining trace
  for (let s = trace.highwayStartStep; s + HIGHWAY_PERIOD < trace.maxStep; s++) {
    assert.equal(trace.stepX[s + HIGHWAY_PERIOD] - trace.stepX[s], trace.cycleDx, `dx at ${s}`);
    assert.equal(trace.stepY[s + HIGHWAY_PERIOD] - trace.stepY[s], trace.cycleDy, `dy at ${s}`);
    assert.equal(trace.stepDir[s + HIGHWAY_PERIOD], trace.stepDir[s], `dir at ${s}`);
    assert.equal(trace.stepPrevState[s + HIGHWAY_PERIOD], trace.stepPrevState[s], `state at ${s}`);
  }
  // And confirm step 9,976 is genuinely NOT yet on the periodic cycle
  const prev = trace.highwayStartStep - 1;
  const stillPeriodicBefore =
    trace.stepX[prev + HIGHWAY_PERIOD] - trace.stepX[prev] === trace.cycleDx &&
    trace.stepY[prev + HIGHWAY_PERIOD] - trace.stepY[prev] === trace.cycleDy &&
    trace.stepDir[prev + HIGHWAY_PERIOD] === trace.stepDir[prev] &&
    trace.stepPrevState[prev + HIGHWAY_PERIOD] === trace.stepPrevState[prev];
  assert.equal(stillPeriodicBefore, false);
});

test("grid cursor seeking forward and backward reproduces exact lit cell count", () => {
  const trace = getLangtonTrace();
  const cursor = new LangtonGridCursor(trace);

  const countLit = (): number => {
    let n = 0;
    for (let i = 0; i < cursor.state.length; i++) if (cursor.state[i] === 1) n++;
    return n;
  };

  for (const target of [0, 4, 5, 104, 1500, 9977, 10500, 500, 12800, 0]) {
    cursor.seekTo(target);
    assert.equal(cursor.step, target);
    assert.equal(countLit(), trace.stepLitCount[target], `lit mismatch at step ${target}`);
  }
  // Spot-check cell (0,0): lit at step 1..4, cleared at step 5
  cursor.seekTo(4);
  assert.equal(cursor.state[gridIndex(0, 0)], 1);
  cursor.seekTo(5);
  assert.equal(cursor.state[gridIndex(0, 0)], 0);
});

test("timeline: 30 fps, 30-45 s including 3 s end card, speed-up in chaos, slow-down on highway, marches off screen", () => {
  const trace = getLangtonTrace();
  assert.equal(LANGTON_FPS, 30);
  assert.equal(LANGTON_END_CARD_FRAMES, 90);
  assert.equal(trace.totalFrames, LANGTON_TOTAL_FRAMES);
  const secs = trace.totalFrames / LANGTON_FPS;
  assert.ok(secs >= 30 && secs <= 45, `duration ${secs}s must be 30-45s`);

  // Step counter strictly non-decreasing and starts at 0
  assert.equal(trace.frameStep[0], 0);
  for (let f = 1; f < LANGTON_SCENE_FRAMES; f++) {
    assert.ok(trace.frameStep[f] >= trace.frameStep[f - 1], `non-monotonic step at frame ${f}`);
  }

  // Speed ramps up sharply through chaos (> 200x), then slows right down (<= 25x) when the highway begins
  const chaosPeakSpeed = Math.max(...trace.frameSpeedMult.slice(360, 560));
  const highwayRevealSpeed = trace.frameSpeedMult[trace.frameStep10000];
  assert.ok(chaosPeakSpeed >= 200, `expected chaos speedup >= 200x, got ${chaosPeakSpeed}`);
  assert.ok(highwayRevealSpeed <= 25, `expected slowdown <= 25x at step 10,000, got ${highwayRevealSpeed}`);

  // Ant visibly crosses off the right screen edge before the scene ends
  assert.ok(trace.frameOffScreen > trace.frameFirstEscape);
  assert.ok(trace.frameOffScreen < LANGTON_SCENE_FRAMES - 45, "ant should exit screen with room for closing hold");
  const endStep = trace.frameStep[LANGTON_SCENE_FRAMES - 1];
  const endPos = gridToScreen(cameraForFrame(LANGTON_SCENE_FRAMES - 1, endStep), trace.stepX[endStep], trace.stepY[endStep]);
  assert.ok(endPos.sx > 1080, `ant should be off right edge at scene end, got sx=${endPos.sx}`);

  // Deterministic across independent runs
  const again = simulateLangtonAnt();
  assert.equal(again.maxStep, trace.maxStep);
  assert.equal(again.highwayStartStep, trace.highwayStartStep);
  assert.equal(again.frameOffScreen, trace.frameOffScreen);
});

test("painter: hook on frame 0, closing caption at end, all text >= 30 px inside Oyren safe bands", () => {
  const trace = getLangtonTrace();
  const sampleFrames = [
    0,
    15,
    180,
    480,
    trace.frameHighwayStart,
    trace.frameStep10000,
    trace.frameFirstEscape + 30,
    920,
    trace.frameOffScreen,
    LANGTON_SCENE_FRAMES - 1,
  ];

  for (const f of sampleFrames) {
    const mock = createMockCanvas();
    paintLangtonAnt(mock.ctx, trace, f);
    assert.ok(mock.texts.length >= 6, `frame ${f} should render header + HUD text`);
    for (const item of mock.texts) {
      const px = Number(/(\d+(?:\.\d+)?)px/.exec(item.font)?.[1] ?? 0);
      assert.ok(px >= MIN_TEXT_PX, `"${item.text}" rendered at ${px}px (< ${MIN_TEXT_PX}px) on frame ${f}`);
      assert.ok(
        item.y > LANGTON_LAYOUT.safeTop && item.y < LANGTON_LAYOUT.safeBottom,
        `"${item.text}" at y=${item.y} violates safe band (${LANGTON_LAYOUT.safeTop}..${LANGTON_LAYOUT.safeBottom}) on frame ${f}`,
      );
      assert.ok(item.x >= 40 && item.x <= 1040, `"${item.text}" x=${item.x} out of horizontal margin on frame ${f}`);
    }
    const joined = mock.texts.map((t) => t.text).join(" ");
    if (f === 0) {
      assert.ok(joined.includes(HOOK_LINE_1), "hook line 1 missing on frame 0");
      assert.ok(joined.includes(HOOK_LINE_2_ACCENT), "hook line 2 missing on frame 0");
      assert.ok(joined.includes("STEP"), "step label missing on frame 0");
      assert.ok(joined.includes("1×"), "speed label missing on frame 0");
    }
    if (f === 480) {
      assert.ok(joined.includes("240×"), "high-speed chaos badge missing at frame 480");
      assert.ok(joined.includes("CHAOS"), "chaos phase tag missing at frame 480");
    }
    if (f === trace.frameStep10000) {
      assert.ok(joined.includes("SLOW"), "slowdown indicator missing at step 10,000");
      assert.ok(joined.includes("HIGHWAY"), "highway phase tag missing at step 10,000");
    }
    if (f >= 920) {
      assert.ok(joined.includes(CLOSING_CAPTION), `closing caption missing on frame ${f}`);
    }
  }
});

test("audio: matches exact duration, headroom safe, and noticeably swells when the highway appears", () => {
  const trace = getLangtonTrace();
  const audio = synthesizeLangtonAntAudio(trace);
  const dataBytes = audio.wav.length - 44;
  const seconds = dataBytes / 4 / LANGTON_SR;
  assert.ok(Math.abs(seconds - trace.totalFrames / LANGTON_FPS) < 0.01, `wav duration ${seconds}s`);
  assert.ok(audio.peakDb < -1.5, `peak too hot: ${audio.peakDb} dBFS`);
  assert.ok(audio.rmsDb > -34 && audio.rmsDb < -10, `unexpected rms: ${audio.rmsDb} dBFS`);

  // Compute RMS in early chaos (2s..8s) vs highway swell (24s..32s) directly from PCM16 samples
  const view = new DataView(audio.wav.buffer, audio.wav.byteOffset + 44, dataBytes);
  const windowRms = (startSec: number, endSec: number): number => {
    const i0 = Math.floor(startSec * LANGTON_SR);
    const i1 = Math.floor(endSec * LANGTON_SR);
    let sumSq = 0;
    for (let i = i0; i < i1; i++) {
      const l = view.getInt16(i * 4, true) / 32768;
      const r = view.getInt16(i * 4 + 2, true) / 32768;
      sumSq += 0.5 * (l * l + r * r);
    }
    return Math.sqrt(sumSq / Math.max(1, i1 - i0));
  };

  const earlyRms = windowRms(2, 8);
  const highwayRms = windowRms(24, 32);
  assert.ok(
    highwayRms > earlyRms * 1.6,
    `expected audio to swell during highway (early RMS=${earlyRms.toFixed(4)}, highway RMS=${highwayRms.toFixed(4)})`,
  );
});
