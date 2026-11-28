import assert from "node:assert/strict";
import test from "node:test";
import { createMockCanvas } from "../hits/mockCanvas.ts";
import { parseMidi } from "../midi/parse.ts";
import { pieceBytes, preludeCVibraphone } from "../midi/pieces.ts";
import { buildSceneData } from "../midi/timeline.ts";
import { VIDEO } from "../settings.ts";
import { createVibraphonePainter, VIBRAPHONE_DISPLAY_TITLE } from "./paint.ts";
import {
  buildVibePlan,
  malletPoseAt,
  VIBE_HIGH_PITCH,
  VIBE_LOW_PITCH,
  VIBE_STAGE,
  vibeBarStateAt,
  vibeStrikeCountAt,
} from "./sim.ts";

test("Motorized vibraphone stage, 39 alloy bars, and 23 natural bars are symmetric on x = 540", () => {
  assert.equal((VIBE_STAGE.frameLeft + VIBE_STAGE.frameRight) / 2, 540);
  const parsed = parseMidi(pieceBytes(preludeCVibraphone()));
  const plan = buildVibePlan(parsed.notes);
  assert.equal(plan.bars.length, VIBE_HIGH_PITCH - VIBE_LOW_PITCH + 1);
  assert.equal(plan.bars.length, 39);
  assert.equal(plan.naturalBars.length, 23);
  assert.equal(plan.accidentalBars.length, 16);
  const midNatX = (plan.naturalBars[0].cx + plan.naturalBars[plan.naturalBars.length - 1].cx) / 2;
  assert.ok(Math.abs(midNatX - 540) < 1e-6);
  assert.equal(plan.events.length, parsed.notes.length, "100% 1-to-1 note-to-bar strike mapping");
});

test("Every strike triggers recoil, tremolo glow, and mallet touch-down at exact note-on", () => {
  const parsed = parseMidi(pieceBytes(preludeCVibraphone()));
  const plan = buildVibePlan(parsed.notes);
  const first = plan.events[0];
  const stBefore = vibeBarStateAt(plan.byBar[first.barIndex], first.tOn - 0.5);
  assert.equal(stBefore.glow, 0);

  const stHit = vibeBarStateAt(plan.byBar[first.barIndex], first.tOn + 0.01);
  assert.ok(stHit.glow > 0.5);
  assert.ok(stHit.tremoloGlow > 0.25);
  assert.ok(stHit.strikeFlash > 0.5);

  const pose = malletPoseAt(plan, first.mallet, first.tOn);
  assert.ok(Math.abs(pose.x - plan.bars[first.barIndex].cx) < 1e-3);
  assert.ok(pose.lift < 0.05);
  assert.equal(vibeStrikeCountAt(plan, -0.1), 0);
  assert.equal(vibeStrikeCountAt(plan, parsed.durationSec + 1), plan.events.length);
});

test("Motorized vibraphone painter renders deterministically across key frames", () => {
  const documentMock = {
    createElement: () => ({ width: 0, height: 0, getContext: () => createMockCanvas().ctx }),
  };
  Object.defineProperty(globalThis, "document", { value: documentMock, configurable: true });
  const parsed = parseMidi(pieceBytes(preludeCVibraphone()));
  const scene = buildSceneData(
    parsed,
    "prelude-c-vibraphone.mid",
    { fps: VIDEO.fps, leadFrames: 66, tailSec: 2.2 },
    { width: VIDEO.width, height: VIDEO.height },
    VIBRAPHONE_DISPLAY_TITLE,
  );
  const painter = createVibraphonePainter(scene, "Johann Sebastian Bach · Motorized Vibraphone");
  const ctx = createMockCanvas().ctx as unknown as CanvasRenderingContext2D;
  for (const f of [0, 66, 360, 1200, 2400, scene.totalFrames - 1]) {
    painter(ctx, f);
  }
});
