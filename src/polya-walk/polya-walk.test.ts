import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { OYREN_BRAND } from "../brand/OyrenBrand.tsx";
import { mulberry32 } from "../shared/prng.ts";
import {
  EXACT_STEPS,
  MAX_STEPS,
  POLYA_LAYOUT,
  WALKERS_PER_WORLD,
  WALK_AUDIO_SR,
  WALK_END_CARD_SECONDS,
  WALK_FPS,
  WALK_GEARS,
  WALK_PAYOFF_FRAME,
  WALK_SCENE_FRAMES,
  WALK_SEED,
  WALK_SIM_END_FRAME,
  WALK_TOTAL_FRAMES,
  getPolyaWalkTrace,
  getTimelineState,
  mulberry32NextU32,
  simulatePolyaWalk,
  synthesizePolyaWalkAudio,
} from "./index.ts";

test("mulberry32NextU32 matches shared mulberry32 bit-for-bit", () => {
  const rng = mulberry32(WALK_SEED);
  let state = WALK_SEED >>> 0;
  for (let i = 0; i < 128; i++) {
    const step = mulberry32NextU32(state);
    state = step.nextState;
    const expected = Math.floor(rng() * 4294967296) >>> 0;
    assert.equal(step.value, expected, `mismatch at draw ${i}`);
  }
});

test("Polya walk simulation is deterministic and obeys lattice parity and step-1 laws", () => {
  const a = simulatePolyaWalk(WALK_SEED, 120, 5000);
  const b = simulatePolyaWalk(WALK_SEED, 120, 5000);
  assert.deepEqual(a.world1D.returnStep, b.world1D.returnStep);
  assert.deepEqual(a.world2D.returnStep, b.world2D.returnStep);
  assert.deepEqual(a.world3D.returnStep, b.world3D.returnStep);
  assert.deepEqual(a.world3D.exactPositions, b.world3D.exactPositions);

  for (const world of [a.world1D, a.world2D, a.world3D]) {
    const dim = world.dim;
    // Bipartite lattice parity: every return to the origin occurs on an even step >= 2.
    for (let w = 0; w < world.returnStep.length; w++) {
      const r = world.returnStep[w];
      assert.ok(r === -1 || (r >= 2 && r <= 5000 && r % 2 === 0), `invalid returnStep=${r} in ${dim}D`);
    }

    // Visual walkers move by exact Manhattan distance 1 on every recorded integer step prior to return.
    for (let w = 0; w < a.visualWalkers; w++) {
      const r = world.returnStep[w];
      const maxS = r > 0 ? Math.min(EXACT_STEPS, r) : EXACT_STEPS;
      const base = w * (EXACT_STEPS + 1) * dim;
      for (let d = 0; d < dim; d++) {
        assert.equal(world.exactPositions[base + d], 0, "walker must start at origin");
      }
      for (let s = 1; s <= maxS; s++) {
        let manhattan = 0;
        for (let d = 0; d < dim; d++) {
          const prev = world.exactPositions[base + (s - 1) * dim + d];
          const curr = world.exactPositions[base + s * dim + d];
          manhattan += Math.abs(curr - prev);
        }
        assert.equal(manhattan, 1, `non-unit step at s=${s} w=${w} in ${dim}D`);
      }
      if (r > 0 && r <= EXACT_STEPS) {
        for (let d = 0; d < dim; d++) {
          assert.equal(world.exactPositions[base + r * dim + d], 0, `walker must be at origin on returnStep=${r}`);
        }
      }
    }
  }
});

test("canonical seed=1921 trace reproduces Polya's theorem with exact counts", () => {
  const trace = getPolyaWalkTrace();
  assert.equal(trace.seed, 1921);
  assert.equal(trace.walkersPerWorld, WALKERS_PER_WORLD);
  assert.equal(trace.maxSteps, MAX_STEPS);
  assert.equal(trace.fps, 30);
  assert.equal(trace.totalFrames, WALK_TOTAL_FRAMES);

  // Verify exact consistency between returnStep, returnedAtFrame, and arrivalsAtFrame.
  for (const world of [trace.world1D, trace.world2D, trace.world3D]) {
    let arrivalSum = 0;
    for (let f = 0; f <= WALK_SIM_END_FRAME; f++) {
      arrivalSum += world.arrivalsAtFrame[f];
      assert.equal(world.returnedAtFrame[f], arrivalSum, `arrival sum mismatch at f=${f} in ${world.dim}D`);
      if (f > 0) {
        assert.ok(world.returnedAtFrame[f] >= world.returnedAtFrame[f - 1], "cumulative returns must be monotonic");
      }
    }
    assert.equal(arrivalSum, world.finalReturned);
  }

  // Real mathematical outcome: 1D -> ~100%, 2D climbs strongly toward 100%, 3D stalls near ~34%.
  const r1 = trace.world1D.finalReturned;
  const r2 = trace.world2D.finalReturned;
  const r3 = trace.world3D.finalReturned;

  assert.ok(r1 >= 990 && r1 <= 1000, `expected 1D >= 99.0%, got ${r1}`);
  assert.ok(r2 >= 760 && r2 <= 860, `expected 2D in [76%, 86%], got ${r2}`);
  assert.ok(r3 >= 310 && r3 <= 370, `expected 3D near 34%, got ${r3}`);

  // 2D keeps climbing substantially after step 1,000 while 3D stalls nearly flat after step 10,000.
  const f1k = Math.round(14.5 * WALK_FPS);
  const f10k = Math.round(19.0 * WALK_FPS);
  const gain2DAfter1k = r2 - trace.world2D.returnedAtFrame[f1k];
  const gain3DAfter10k = r3 - trace.world3D.returnedAtFrame[f10k];
  assert.ok(gain2DAfter1k >= 100, `expected 2D to keep climbing after 1k steps, gained ${gain2DAfter1k}`);
  assert.ok(gain3DAfter10k <= 6, `expected 3D to stall after 10k steps, gained ${gain3DAfter10k}`);
});

test("timeline pacing, speed labels, and phone-safe typography constraints hold", () => {
  const durationSec = WALK_TOTAL_FRAMES / WALK_FPS;
  assert.ok(durationSec >= 30 && durationSec <= 45, `duration ${durationSec}s out of 30..45s window`);
  assert.equal(WALK_END_CARD_SECONDS, OYREN_BRAND.endCardSeconds);

  let prevStep = 0;
  const seenLabels = new Set<string>();
  for (let f = 0; f < WALK_SCENE_FRAMES; f++) {
    const tl = getTimelineState(f);
    assert.ok(tl.step >= prevStep, `step decreased at frame ${f}`);
    prevStep = tl.step;
    seenLabels.add(tl.speedLabel);
  }
  assert.equal(prevStep, MAX_STEPS);
  for (const gear of WALK_GEARS) {
    assert.ok(seenLabels.has(gear.label), `missing speed label ${gear.label}`);
  }
  assert.ok(seenLabels.has("200K DONE"));
  assert.equal(getTimelineState(WALK_PAYOFF_FRAME).phase, "payoff");

  // Safe zones: clear of top Oyren wordmark (y=87..137) and closing CTA pill (y=1712..1824).
  assert.ok(POLYA_LAYOUT.safeTopY > 140);
  assert.ok(POLYA_LAYOUT.safeBottomY < 1710);
  assert.ok(POLYA_LAYOUT.minFontPx >= 30);

  // Verify every font size in paint.ts is >= 30 px for phone readability.
  const paintSrc = readFileSync(new URL("./paint.ts", import.meta.url), "utf8");
  const fontMatches = [...paintSrc.matchAll(/(\d+)px \$\{FONT\}/g)];
  assert.ok(fontMatches.length >= 10, "expected font declarations in paint.ts");
  for (const m of fontMatches) {
    const px = Number(m[1]);
    assert.ok(px >= 30, `found sub-30px font size (${px}px) in paint.ts`);
  }
});

test("synthesized stereo WAV has exact duration, safe headroom, stereo spread, and smooth end fade", () => {
  const trace = getPolyaWalkTrace();
  const audio = synthesizePolyaWalkAudio(trace);

  assert.equal(Buffer.from(audio.wav.subarray(0, 4)).toString("ascii"), "RIFF");
  assert.equal(Buffer.from(audio.wav.subarray(8, 12)).toString("ascii"), "WAVE");

  const view = new DataView(audio.wav.buffer, audio.wav.byteOffset, audio.wav.byteLength);
  const channels = view.getUint16(22, true);
  const sampleRate = view.getUint32(24, true);
  const dataBytes = view.getUint32(40, true);
  const expectedSamples = Math.round((WALK_TOTAL_FRAMES * WALK_AUDIO_SR) / WALK_FPS);

  assert.equal(channels, 2);
  assert.equal(sampleRate, WALK_AUDIO_SR);
  assert.equal(dataBytes, expectedSamples * 4);
  assert.ok(audio.peakDb <= -1.8 && audio.peakDb >= -6.5, `unexpected peakDb=${audio.peakDb}`);
  assert.ok(audio.rmsDb >= -26 && audio.rmsDb <= -12, `unexpected rmsDb=${audio.rmsDb}`);

  // Verify stereo separation (L != R) during active early arrival burst around t = 1.5..6.0s
  let diffSum = 0;
  const sA = Math.round(1.5 * WALK_AUDIO_SR);
  const sB = Math.round(6.0 * WALK_AUDIO_SR);
  for (let i = sA; i < sB; i += 4) {
    const l = view.getInt16(44 + i * 4, true);
    const r = view.getInt16(44 + i * 4 + 2, true);
    diffSum += Math.abs(l - r);
  }
  assert.ok(diffSum > 10000, "expected non-trivial L/R stereo separation across 1D/2D/3D channels");

  // Verify end-card tail fades cleanly to near silence over the final 0.5 s
  let tailPeak = 0;
  const tailStart = expectedSamples - Math.round(0.5 * WALK_AUDIO_SR);
  for (let i = tailStart; i < expectedSamples; i++) {
    const l = Math.abs(view.getInt16(44 + i * 4, true));
    const r = Math.abs(view.getInt16(44 + i * 4 + 2, true));
    if (l > tailPeak) tailPeak = l;
    if (r > tailPeak) tailPeak = r;
  }
  assert.ok(tailPeak < 120, `expected smooth end-card silence tail, got peak=${tailPeak}/32767`);
});
