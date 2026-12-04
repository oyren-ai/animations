import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  ANGLE_STEP_DEG,
  COMPETITORS,
  HOOK_TEXT,
  MIN_TEXT_PX,
  PENDULUM_AUDIO_SR,
  PENDULUM_FPS,
  PENDULUM_LAYOUT,
  RACE_FRAMES,
  RACE_SECONDS,
  RK4_DT,
  SPLIT_REMINDER_TEXT,
  TOTAL_FRAMES,
  detSinCos,
  simulateDoublePendulumRace,
  synthesizeDoublePendulumAudio,
} from "./index.ts";

const trace = simulateDoublePendulumRace();

test("three double pendulums start exactly 0.001 degrees apart with identical physical constants", () => {
  assert.equal(COMPETITORS.length, 3);
  assert.equal(ANGLE_STEP_DEG, 0.001);
  assert.ok(Math.abs(COMPETITORS[1].initialTheta1Deg - COMPETITORS[0].initialTheta1Deg - 0.001) < 1e-12);
  assert.ok(Math.abs(COMPETITORS[2].initialTheta1Deg - COMPETITORS[1].initialTheta1Deg - 0.001) < 1e-12);
  assert.equal(COMPETITORS[0].initialTheta2Deg, COMPETITORS[1].initialTheta2Deg);
  assert.equal(COMPETITORS[1].initialTheta2Deg, COMPETITORS[2].initialTheta2Deg);
  assert.ok(RK4_DT <= 1 / 2400, `Expected small RK4 step, got dt=${RK4_DT}`);
});

test("RK4 integration conserves total mechanical energy to < 1e-8 J over all 40 seconds", () => {
  for (const run of trace.runs) {
    assert.ok(
      run.maxEnergyDrift < 1e-8,
      `${run.competitor.name} energy drift too large: ${run.maxEnergyDrift}`,
    );
    assert.equal(run.theta1.length, RACE_FRAMES + 1);
    assert.equal(run.frameFlipCount.length, RACE_FRAMES + 1);
    assert.equal(run.frameFlipCount[RACE_FRAMES], run.flips.length);
  }
});

test("pendulums move in unison at first, split apart in chaos, and produce a clear first flip and 40s winner", () => {
  // Unison for at least the first 3.5 seconds (< 1 cm tip spread)
  assert.ok(trace.frameMaxTipSpreadM[0] < 1e-4);
  assert.ok(trace.frameMaxTipSpreadM[3 * PENDULUM_FPS] < 0.01);

  // Dramatic split between 4s and 10s
  assert.ok(trace.splitTime >= 4 && trace.splitTime <= 10, `Unexpected splitTime=${trace.splitTime}`);
  assert.ok(trace.frameMaxTipSpreadM[Math.round(8 * PENDULUM_FPS)] > 1.0);

  // First flip happens after they split with clear separation from 2nd competitor's first flip
  assert.ok(trace.firstFlip.crestTime > trace.splitTime);
  const firstPerComp = trace.runs.map((r) => r.flips[0]?.crestTime ?? Infinity).sort((a, b) => a - b);
  assert.ok(firstPerComp[1] - firstPerComp[0] >= 0.5, "Expected unmistakable first-flip lead");

  // Unambiguous winner at 40s with genuine lead changes
  const sortedFinal = [...trace.finalCounts].sort((a, b) => b - a);
  assert.ok(sortedFinal[0] > sortedFinal[1], `Expected strict winner, got ${trace.finalCounts.join("-")}`);
  assert.equal(trace.finalCounts[trace.winnerIndex], sortedFinal[0]);
  assert.ok(trace.milestones.length >= 3, "Expected dramatic mid-race ties / lead changes");

  // Every flip count array is monotonic and exact
  for (const run of trace.runs) {
    for (let f = 1; f <= RACE_FRAMES; f++) {
      assert.ok(run.frameFlipCount[f] >= run.frameFlipCount[f - 1]);
    }
    for (const ev of run.flips) {
      assert.ok(ev.crestTime >= 0 && ev.crestTime <= RACE_SECONDS);
      assert.ok(ev.completeTime > ev.crestTime && ev.completeTime <= RACE_SECONDS);
    }
  }
});

test("pure IEEE-754 detSinCos matches Math.sin/Math.cos to < 1e-15 across [-500, 500]", () => {
  for (let i = -5000; i <= 5000; i++) {
    const x = i * 0.1;
    const [s, c] = detSinCos(x);
    assert.ok(Math.abs(s - Math.sin(x)) < 1e-15, `sin error at x=${x}`);
    assert.ok(Math.abs(c - Math.cos(x)) < 1e-15, `cos error at x=${x}`);
  }
});

test("simulation is strictly deterministic across repeated runs and reproduces exact photo finish", () => {
  const again = simulateDoublePendulumRace();
  assert.deepEqual(again.finalCounts, trace.finalCounts);
  assert.deepEqual(trace.finalCounts, [16, 13, 15]);
  assert.equal(trace.winnerIndex, 0);
  assert.equal(trace.firstFlip.competitorIndex, 2);
  assert.equal(again.splitFrame, trace.splitFrame);
  assert.equal(again.firstFlip.competitorIndex, trace.firstFlip.competitorIndex);
  assert.equal(again.firstFlip.crestTime, trace.firstFlip.crestTime);
  assert.equal(again.runs[0].theta2[RACE_FRAMES], trace.runs[0].theta2[RACE_FRAMES]);
});

test("layout stays inside Oyren safe bands and keeps all canvas typography >= 30 px", () => {
  assert.equal(PENDULUM_LAYOUT.width, 1080);
  assert.equal(PENDULUM_LAYOUT.height, 1920);
  assert.equal(MIN_TEXT_PX, 30);
  assert.equal(HOOK_TEXT.full, "3 pendulums. they start 0.001 degrees apart. which flips first?");
  assert.equal(SPLIT_REMINDER_TEXT, "they started 0.001 degrees apart");

  // Safe band checks: hook below 172, scoreboard above 1705, arena reach inside arena box
  assert.ok(PENDULUM_LAYOUT.hookLine1Y - 22 > PENDULUM_LAYOUT.safeTop);
  assert.ok(PENDULUM_LAYOUT.boardY + PENDULUM_LAYOUT.boardH < PENDULUM_LAYOUT.safeBottom);
  const maxR = PENDULUM_LAYOUT.armPx * 2;
  assert.ok(PENDULUM_LAYOUT.pivotY - maxR > PENDULUM_LAYOUT.arenaY + 20);
  assert.ok(PENDULUM_LAYOUT.pivotY + maxR < PENDULUM_LAYOUT.arenaY + PENDULUM_LAYOUT.arenaH - 20);
  assert.ok(PENDULUM_LAYOUT.pivotX - maxR > PENDULUM_LAYOUT.arenaX + 20);
  assert.ok(PENDULUM_LAYOUT.pivotX + maxR < PENDULUM_LAYOUT.arenaX + PENDULUM_LAYOUT.arenaW - 20);

  // Source guard: every ctx.font px size in paint.ts is >= 30 px
  const paintSrc = readFileSync(new URL("./paint.ts", import.meta.url), "utf8");
  const fontSizes = [...paintSrc.matchAll(/(\d+)px \$\{CR_FONT\}/g)].map((m) => Number(m[1]));
  assert.ok(fontSizes.length >= 10, "Expected font size literals in paint.ts");
  for (const px of fontSizes) {
    assert.ok(px >= MIN_TEXT_PX, `Found font size ${px}px < ${MIN_TEXT_PX}px in paint.ts`);
  }
});

test("procedural flip soundtrack is valid 48 kHz stereo PCM16 WAV with healthy headroom and exact duration", () => {
  const audio = synthesizeDoublePendulumAudio(trace);
  assert.equal(String.fromCharCode(...audio.wav.slice(0, 4)), "RIFF");
  assert.equal(String.fromCharCode(...audio.wav.slice(8, 12)), "WAVE");

  const view = new DataView(audio.wav.buffer, audio.wav.byteOffset, audio.wav.byteLength);
  assert.equal(view.getUint16(22, true), 2); // stereo
  assert.equal(view.getUint32(24, true), PENDULUM_AUDIO_SR);
  const dataBytes = view.getUint32(40, true);
  const expectedSamples = Math.round((TOTAL_FRAMES * PENDULUM_AUDIO_SR) / PENDULUM_FPS);
  assert.equal(dataBytes, expectedSamples * 4);

  // Peak <= -1.5 dBFS (no clipping) and audible warm RMS
  assert.ok(audio.peakDb <= -1.5 && audio.peakDb >= -8.0, `Unexpected peakDb=${audio.peakDb}`);
  assert.ok(audio.rmsDb <= -10.0 && audio.rmsDb >= -28.0, `Unexpected rmsDb=${audio.rmsDb}`);
});
