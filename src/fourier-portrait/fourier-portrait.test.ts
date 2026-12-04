import assert from "node:assert/strict";
import test from "node:test";
import { createMockCanvas } from "../hits/mockCanvas.ts";
import {
  DRAWING_END_FRAME,
  END_CARD_FRAMES,
  FOURIER_FPS,
  FOURIER_LAYOUT,
  FOURIER_MAX_CIRCLES,
  FOURIER_MAX_K,
  FOURIER_SR,
  FOURIER_STAGES,
  HOOK_LINE_1,
  HOOK_LINE_2,
  MIN_TEXT_PX,
  PORTRAIT_META,
  PORTRAIT_PATH_XY,
  REVEAL_SLIDE_FRAMES,
  REVEAL_START_FRAME,
  SCENE_FRAMES,
  TOTAL_FRAMES,
  computeMatchPercent,
  computePortraitDft,
  evaluateEpicycles,
  evaluateTip,
  frameStateAt,
  getFourierPortraitTrace,
  heightToPentatonicHz,
  paintFourierPortrait,
  sampleFourierCurve,
  simulateFourierPortrait,
  synthesizeFourierPortraitAudio,
} from "./index.ts";

test("extracted portrait path is well-formed, normalized, and matches metadata", () => {
  assert.equal(PORTRAIT_PATH_XY.length, PORTRAIT_META.sampleCount * 2);
  assert.equal(PORTRAIT_META.sampleCount, 2048);
  assert.equal(PORTRAIT_META.licence, "Public domain");
  assert.ok(PORTRAIT_META.sourceUrl.startsWith("https://commons.wikimedia.org/wiki/File:"));
  for (let i = 0; i < PORTRAIT_PATH_XY.length; i++) {
    const v = PORTRAIT_PATH_XY[i];
    assert.ok(Number.isFinite(v) && v >= 0 && v <= 1, `coord ${i} out of [0,1]: ${v}`);
  }
});

test("DFT math: exact Parseval identity, descending amplitude order, and true circular links", () => {
  const model = computePortraitDft(PORTRAIT_PATH_XY, PORTRAIT_META.imageW, PORTRAIT_META.imageH, FOURIER_MAX_K);
  assert.equal(model.modes.length, FOURIER_MAX_CIRCLES);
  assert.equal(model.modes.length, 300);

  // Modes strictly sorted descending by amplitude
  for (let i = 1; i < model.modes.length; i++) {
    assert.ok(model.modes[i - 1].amplitude >= model.modes[i].amplitude, `unsorted at ${i}`);
  }

  // Parseval identity check: direct sample-by-sample RMSE matches computeMatchPercent to < 1e-10
  for (const n of [5, 20, 75, 300]) {
    const curve = sampleFourierCurve(model, n, model.sampleCount);
    let sqErr = 0;
    for (let m = 0; m < model.sampleCount; m++) {
      const dx = model.pathX[m] - curve.xs[m];
      const dy = model.pathY[m] - curve.ys[m];
      sqErr += dx * dx + dy * dy;
    }
    const directRelRmse = Math.sqrt(sqErr / model.sampleCount / model.centeredVariance);
    const directMatch = (1 - directRelRmse) * 100;
    const parsevalMatch = computeMatchPercent(model, n);
    assert.ok(Math.abs(directMatch - parsevalMatch) < 1e-9, `Parseval mismatch at N=${n}: ${directMatch} vs ${parsevalMatch}`);
  }

  // Match strictly improves with more circles and reaches > 98% at 300 circles
  const m5 = computeMatchPercent(model, 5);
  const m20 = computeMatchPercent(model, 20);
  const m75 = computeMatchPercent(model, 75);
  const m300 = computeMatchPercent(model, 300);
  assert.ok(m5 < m20 && m20 < m75 && m75 < m300, `non-monotonic match: ${m5}, ${m20}, ${m75}, ${m300}`);
  assert.ok(m300 > 98.0, `expected >98% match at 300 circles, got ${m300.toFixed(2)}%`);

  // Epicycle chain continuity & true Euclidean circle radius identity
  const { links, tipX, tipY } = evaluateEpicycles(model, 300, 1.2345);
  assert.equal(links.length, 300);
  assert.equal(links[0].fromX, model.dc.re);
  assert.equal(links[0].fromY, model.dc.im);
  for (let i = 0; i < links.length; i++) {
    const l = links[i];
    const len = Math.hypot(l.toX - l.fromX, l.toY - l.fromY);
    assert.ok(Math.abs(len - l.radius) < 1e-12, `link ${i} radius mismatch: ${len} vs ${l.radius}`);
    if (i > 0) {
      assert.equal(l.fromX, links[i - 1].toX);
      assert.equal(l.fromY, links[i - 1].toY);
    }
  }
  assert.equal(links[links.length - 1].toX, tipX);
  assert.equal(links[links.length - 1].toY, tipY);

  const tipOnly = evaluateTip(model, 300, 1.2345);
  assert.ok(Math.abs(tipOnly.x - tipX) < 1e-12);
  assert.ok(Math.abs(tipOnly.y - tipY) < 1e-12);
});

test("timeline: 30 fps, 30-45 s including 3 s end card, deterministic stages", () => {
  const trace = getFourierPortraitTrace();
  assert.equal(FOURIER_FPS, 30);
  assert.equal(END_CARD_FRAMES, 90);
  const secs = trace.totalFrames / FOURIER_FPS;
  assert.ok(secs >= 30 && secs <= 45, `duration ${secs}s out of 30-45s`);
  assert.equal(trace.totalFrames, TOTAL_FRAMES);
  assert.equal(trace.sceneFrames, SCENE_FRAMES);
  assert.deepEqual(
    FOURIER_STAGES.map((s) => s.circles),
    [5, 20, 75, 300],
  );

  // Frame 0 is actively tracing Stage 0 (5 circles)
  const s0 = frameStateAt(trace, 0);
  assert.equal(s0.stage.index, 0);
  assert.equal(s0.activeCircles, 5);
  assert.equal(s0.phase, "trace");
  assert.ok(s0.angle > 0);

  // Reveal starts right at DRAWING_END_FRAME
  const preReveal = frameStateAt(trace, REVEAL_START_FRAME - 1);
  assert.equal(preReveal.phase, "hold");
  assert.equal(preReveal.activeCircles, 300);

  const atReveal = frameStateAt(trace, REVEAL_START_FRAME + REVEAL_SLIDE_FRAMES);
  assert.equal(atReveal.phase, "reveal");
  assert.equal(atReveal.revealProgress, 1);

  // Deterministic across independent runs
  const again = simulateFourierPortrait();
  assert.equal(again.model.modes[0].amplitude, trace.model.modes[0].amplitude);
  assert.equal(again.tipX[400], trace.tipX[400]);
  assert.equal(again.tipY[400], trace.tipY[400]);
});

test("painter: exact hook on frame 0, reveal credits at end, all text >= 30 px inside safe area", () => {
  const trace = getFourierPortraitTrace();
  const sampleFrames = [
    0,
    60,
    FOURIER_STAGES[1].startFrame + 6,
    FOURIER_STAGES[1].startFrame + 60,
    FOURIER_STAGES[2].startFrame + 80,
    FOURIER_STAGES[3].startFrame + 10,
    FOURIER_STAGES[3].startFrame + 180,
    DRAWING_END_FRAME - 5,
    REVEAL_START_FRAME + 15,
    REVEAL_START_FRAME + 60,
    SCENE_FRAMES - 1,
  ];

  for (const f of sampleFrames) {
    const mock = createMockCanvas();
    paintFourierPortrait(mock.ctx, trace, f, null);
    assert.ok(mock.texts.length >= 4, `frame ${f} should render readable text`);
    for (const t of mock.texts) {
      const px = Number(/(\d+(?:\.\d+)?)px/.exec(t.font)?.[1] ?? 0);
      assert.ok(px >= MIN_TEXT_PX, `"${t.text}" at ${px}px on frame ${f}`);
      assert.ok(
        t.y > FOURIER_LAYOUT.safeTop && t.y < FOURIER_LAYOUT.safeBottom,
        `"${t.text}" y=${t.y} outside safe area on frame ${f}`,
      );
      assert.ok(t.x >= 40 && t.x <= 1040, `"${t.text}" x=${t.x} outside margins on frame ${f}`);
    }

    if (f === 0) {
      const joined = mock.texts.map((t) => t.text).join(" ");
      assert.ok(joined.includes("300") && joined.includes("spinning circles."), `missing hook line 1: ${joined}`);
      assert.ok(joined.includes(HOOK_LINE_2), `missing hook line 2: ${joined}`);
    }
    if (f === SCENE_FRAMES - 1) {
      const joined = mock.texts.map((t) => t.text).join(" ");
      assert.ok(joined.includes(PORTRAIT_META.title), `missing title on reveal: ${joined}`);
      assert.ok(joined.includes(PORTRAIT_META.artist), `missing artist on reveal: ${joined}`);
      assert.ok(joined.includes("300 circles"), `missing drawing caption on reveal: ${joined}`);
      assert.ok(joined.includes("Original painting"), `missing painting caption on reveal: ${joined}`);
    }
  }
  assert.equal(HOOK_LINE_1, "300 spinning circles.");
});

test("audio: duration matches clip, calm headroom below -1.5 dBFS, height-monotonic pitch ladder", () => {
  const trace = getFourierPortraitTrace();
  const audio = synthesizeFourierPortraitAudio(trace);
  const dataBytes = audio.wav.length - 44;
  const seconds = dataBytes / 4 / FOURIER_SR;
  assert.ok(Math.abs(seconds - trace.totalFrames / FOURIER_FPS) < 0.01, `wav duration ${seconds}s`);
  assert.ok(audio.peakDb < -1.5, `peak ${audio.peakDb} dBFS too hot`);
  assert.ok(audio.rmsDb > -38 && audio.rmsDb < -10, `rms ${audio.rmsDb} dBFS out of calm range`);

  // Higher in portrait (smaller y) -> higher or equal frequency
  let prev = Infinity;
  for (let step = 0; step <= 20; step++) {
    const y = step / 20;
    const hz = heightToPentatonicHz(y);
    assert.ok(hz <= prev, `non-monotonic pitch at y=${y}: ${hz} > ${prev}`);
    prev = hz;
  }
});
