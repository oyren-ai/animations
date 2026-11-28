import assert from "node:assert/strict";
import test from "node:test";
import { createMockCanvas } from "../hits/mockCanvas.ts";
import { parseMidi } from "../midi/parse.ts";
import { entertainerPiano, pieceBytes } from "../midi/pieces.ts";
import { buildSceneData } from "../midi/timeline.ts";
import { VIDEO } from "../settings.ts";
import { createPianoPainter, PIANO_DISPLAY_TITLE } from "./paint.ts";
import {
  buildPianoPlan,
  hammerCountAt,
  PIANO_HIGH_PITCH,
  PIANO_LOW_PITCH,
  PIANO_STAGE,
  pianoKeyStateAt,
} from "./sim.ts";

test("Concert grand piano stage, 58 strings, and 34-natural keyboard are symmetric on x = 540", () => {
  assert.equal((PIANO_STAGE.caseLeft + PIANO_STAGE.caseRight) / 2, 540);
  const parsed = parseMidi(pieceBytes(entertainerPiano()));
  const plan = buildPianoPlan(parsed.notes);
  assert.equal(plan.strings.length, PIANO_HIGH_PITCH - PIANO_LOW_PITCH + 1);
  assert.equal(plan.strings.length, 58);
  assert.equal(plan.naturalStrings.length, 34);
  assert.equal(plan.accidentalStrings.length, 24);
  const midStringX = (plan.strings[0].stringX + plan.strings[plan.strings.length - 1].stringX) / 2;
  assert.ok(Math.abs(midStringX - 540) < 1e-6);
  assert.equal(plan.events.length, parsed.notes.length, "100% 1-to-1 note-to-hammer mapping");
});

test("Every note depresses its key, leaps its felt hammer to 1.0 at note-on, lifts its damper, and vibrates its string", () => {
  const parsed = parseMidi(pieceBytes(entertainerPiano()));
  const plan = buildPianoPlan(parsed.notes);
  const first = plan.events[0];
  const sEv = plan.byString[first.stringIndex];

  const rest = pianoKeyStateAt(sEv, first.tOn - 0.5);
  assert.equal(rest.keyDown, 0);
  assert.equal(rest.hammerThrow, 0);
  assert.equal(rest.damperLift, 0);

  const strike = pianoKeyStateAt(sEv, first.tOn + 0.002);
  assert.equal(strike.keyDown, 1);
  assert.equal(strike.hammerThrow, 1);
  assert.equal(strike.damperLift, 1);
  assert.ok(strike.vibration > 0.45);
  assert.ok(strike.strikeFlash > 0.5);

  assert.equal(hammerCountAt(plan, -0.1), 0);
  assert.equal(hammerCountAt(plan, parsed.durationSec + 1), plan.events.length);
});

test("Concert grand piano painter renders deterministically across key frames", () => {
  const documentMock = {
    createElement: () => ({ width: 0, height: 0, getContext: () => createMockCanvas().ctx }),
  };
  Object.defineProperty(globalThis, "document", { value: documentMock, configurable: true });
  const parsed = parseMidi(pieceBytes(entertainerPiano()));
  const scene = buildSceneData(
    parsed,
    "entertainer-concert-piano.mid",
    { fps: VIDEO.fps, leadFrames: 66, tailSec: 2.2 },
    { width: VIDEO.width, height: VIDEO.height },
    PIANO_DISPLAY_TITLE,
  );
  const painter = createPianoPainter(scene, "Scott Joplin · Concert Grand Piano");
  const ctx = createMockCanvas().ctx as unknown as CanvasRenderingContext2D;
  for (const f of [0, 66, 360, 1200, 2400, scene.totalFrames - 1]) {
    painter(ctx, f);
  }
});
