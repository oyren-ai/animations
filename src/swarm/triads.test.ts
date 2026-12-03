import assert from "node:assert/strict";
import test from "node:test";
import { SAMPLE_RATE, SAMPLES_PER_FRAME } from "../audio.ts";
import { OYREN_END_CARD_FRAMES } from "../brand/OyrenBrand.tsx";
import { VIDEO } from "../settings.ts";
import { synthesizeSwarmWav } from "./audio.ts";
import { analyzeSwarm, simulateSwarm, SWARM_FPS, SWARM_HOLD_FRAMES } from "./sim.ts";
import {
  asSwarmAudioDefinition,
  paintTriadFrame,
  simulateTriadDefinition,
  TRIAD_DEFINITIONS,
  TRIAD_MIN_FONT_PX,
  TRIAD_SAFE,
} from "./triads.ts";

function makeMockCanvasContext(): CanvasRenderingContext2D {
  let currentFont = '600 30px "Inter Variable"';
  const gradientStub = { addColorStop() {} };
  const target: Record<string, unknown> = {
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    miterLimit: 10,
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    textAlign: "left",
    textBaseline: "alphabetic",
    get font() {
      return currentFont;
    },
    set font(v: string) {
      currentFont = v;
    },
    measureText(str: string) {
      const match = /(\d+(?:\.\d+)?)px/.exec(currentFont);
      const size = match ? Number(match[1]) : 30;
      const width = str.length * size * 0.5;
      return {
        width,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: width,
        actualBoundingBoxAscent: size * 0.76,
        actualBoundingBoxDescent: size * 0.22,
      };
    },
    createRadialGradient: () => gradientStub,
    createLinearGradient: () => gradientStub,
  };
  return new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) return obj[prop as string];
      return () => {};
    },
    set(obj, prop, val) {
      obj[prop as string] = val;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

test("all three viral triads have exact required cycles, disclaimers, 180 sprites, first-second contact, and 1/180 half-way comebacks", () => {
  assert.equal(TRIAD_DEFINITIONS.length, 3);

  const rematch = TRIAD_DEFINITIONS.find((d) => d.slug === "triad-elements-rematch");
  const rps = TRIAD_DEFINITIONS.find((d) => d.slug === "triad-rock-paper-scissors");
  const ctb = TRIAD_DEFINITIONS.find((d) => d.slug === "triad-code-tests-bugs");
  assert.ok(rematch && rps && ctb);

  assert.equal(rematch.skin.rules, "fire burns leaf · leaf drinks water · water douses fire");
  assert.equal(rps.skin.rules, "rock blunts scissors · scissors cut paper · paper covers rock");
  assert.equal(ctb.skin.rules, "tests catch bugs · bugs break code · code passes tests");
  assert.equal(rematch.headerBadge, "REMATCH");

  for (const triad of TRIAD_DEFINITIONS) {
    assert.equal(triad.disclaimer, "a random simulation");
    assert.equal(triad.config.count, 180);
    assert.equal(triad.config.types, 3);

    const trace = simulateTriadDefinition(triad.slug);
    const replay = simulateSwarm({ ...triad.config, id: triad.config.id + "-replay" });
    assert.equal(trace.winFrame, replay.winFrame);
    assert.equal(trace.winner, replay.winner);
    assert.deepEqual(trace.events, replay.events);

    assert.ok(trace.finished, `${triad.id}: did not reach single winner`);
    assert.equal(trace.totalFrames, trace.winFrame + SWARM_HOLD_FRAMES);
    const totalSecWithEndCard = (trace.totalFrames + OYREN_END_CARD_FRAMES) / VIDEO.fps;
    assert.ok(
      totalSecWithEndCard >= 36.0 && totalSecWithEndCard <= 41.0,
      `${triad.id}: duration ${totalSecWithEndCard.toFixed(2)}s outside 36..41s`,
    );

    // Contact strictly inside the first second (no intro!).
    const firstContactSec = trace.events[0].frame / SWARM_FPS;
    assert.ok(
      firstContactSec > 0 && firstContactSec <= 1.0,
      `${triad.id}: first contact at ${firstContactSec.toFixed(2)}s (> 1.0s)`,
    );

    // Eventual winner must be strictly smallest (1/180!) in the half-way window [40%..64%] of winFrame.
    const f0 = Math.floor(trace.winFrame * 0.4);
    const f1 = Math.floor(trace.winFrame * 0.64);
    let minHalfCount = Infinity;
    let wasStrictlySmallest = false;
    for (let f = f0; f <= f1; f++) {
      const wc = trace.counts[f * 3 + trace.winner];
      if (wc < minHalfCount) minHalfCount = wc;
      const others = [0, 1, 2].filter((k) => k !== trace.winner).map((k) => trace.counts[f * 3 + k]);
      if (wc > 0 && others.every((c) => c > wc)) wasStrictlySmallest = true;
    }
    assert.ok(wasStrictlySmallest, `${triad.id}: winner was never strictly smallest near half-way`);
    assert.ok(minHalfCount <= 3, `${triad.id}: half-way low count ${minHalfCount} (> 3)`);

    const metrics = analyzeSwarm(trace);
    assert.ok(metrics.leadChanges >= 4, `${triad.id}: only ${metrics.leadChanges} lead changes`);
  }

  // Dry line "bugs win. as usual." only applies because Bugs genuinely won the unscripted seed.
  const ctbTrace = simulateTriadDefinition("triad-code-tests-bugs");
  assert.equal(ctb.skin.types[ctbTrace.winner].name, "bugs");
  assert.equal(ctb.winnerSublines?.[ctbTrace.winner], "bugs win. as usual.");
});

test("triad HUD obeys safe zone, >= 30 px phone readability, REMATCH opening tag, and winner card", () => {
  const ctx = makeMockCanvasContext();
  for (const triad of TRIAD_DEFINITIONS) {
    const trace = simulateTriadDefinition(triad.slug);
    for (const f of [0, 60, Math.floor(trace.winFrame * 0.5), trace.winFrame - 1, trace.winFrame + 15, trace.totalFrames - 1]) {
      const boxes = paintTriadFrame(ctx, triad, trace, f);
      for (const box of boxes) {
        assert.ok(
          box.left >= TRIAD_SAFE.left - 0.5 &&
            box.right <= TRIAD_SAFE.right + 0.5 &&
            box.top >= TRIAD_SAFE.top - 0.5 &&
            box.bottom <= TRIAD_SAFE.bottom + 0.5,
          `${triad.id} f${f}: box escaped safe zone: ${JSON.stringify(box)}`,
        );
        if (box.meaningful && box.fontSize !== undefined) {
          assert.ok(
            box.fontSize >= TRIAD_MIN_FONT_PX,
            `${triad.id} f${f}: "${box.label}" at ${box.fontSize}px (< ${TRIAD_MIN_FONT_PX}px)`,
          );
        }
      }
      assert.ok(boxes.some((b) => b.label === triad.skin.rules));
      assert.ok(boxes.some((b) => b.label.includes("a random simulation")));
      assert.ok(boxes.some((b) => b.label === "bar"));
    }

    const f0Boxes = paintTriadFrame(ctx, triad, trace, 0);
    if (triad.headerBadge) {
      assert.ok(f0Boxes.some((b) => b.label.includes(triad.headerBadge!)), `${triad.id}: missing header badge`);
    }

    const verb = triad.winVerbs?.[trace.winner] ?? "WINS";
    const expectedWin = `${triad.skin.types[trace.winner].caption} ${verb}`;
    assert.ok(!paintTriadFrame(ctx, triad, trace, trace.winFrame - 1).some((b) => b.label === expectedWin));
    assert.ok(paintTriadFrame(ctx, triad, trace, trace.winFrame + 20).some((b) => b.label === expectedWin));
  }
});

test("triad audio synthesizes deterministically with valid PCM16 WAV headers and safe headroom", () => {
  for (const triad of TRIAD_DEFINITIONS) {
    const trace = simulateTriadDefinition(triad.slug);
    const wav = synthesizeSwarmWav(trace, asSwarmAudioDefinition(triad));
    assert.equal(wav.toString("ascii", 0, 4), "RIFF");
    assert.equal(wav.readUInt32LE(24), SAMPLE_RATE);
    assert.equal(wav.length, 44 + trace.totalFrames * SAMPLES_PER_FRAME * 2);
    assert.deepEqual(wav, synthesizeSwarmWav(trace, asSwarmAudioDefinition(triad)));
  }
});
