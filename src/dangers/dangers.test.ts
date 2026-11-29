import assert from "node:assert/strict";
import test from "node:test";
import { createMockCanvas } from "../hits/mockCanvas.ts";
import { VIDEO } from "../settings.ts";
import {
  DANGER_COMPOSITIONS,
  DANGER_END_CARD_FRAMES,
  simulateClip1Disk,
  simulateClip2Files,
  simulateClip3Injection,
  simulateClip4Cut20,
} from "./index.ts";

const BANNED_WORDS = /\b(secure|security|safe|safely|safety|sandbox|sandboxed|sandboxing|isolated|isolation|isolate|protected|protection|protect)\b/i;
const PRODUCT_OR_SOURCE_NAMES = /\b(claude|codex|cursor|copilot|windsurf|openai|anthropic|perplexity|comet|sandisk|western digital|samsung|kingston|crucial|willison|brave|macos|windows|replit)\b/i;
const DASH_CHARS = /[-–—]/;
const EMOJI_RE = /\p{Extended_Pictographic}/u;

test("all four danger compositions have valid specs, exact durations, and >= 2.5 s closing holds", () => {
  assert.equal(DANGER_COMPOSITIONS.length, 4);
  const ids = new Set<string>();
  const slugs = new Set<string>();
  for (const mod of DANGER_COMPOSITIONS) {
    assert.ok(!ids.has(mod.spec.id), `duplicate id ${mod.spec.id}`);
    assert.ok(!slugs.has(mod.spec.slug), `duplicate slug ${mod.spec.slug}`);
    ids.add(mod.spec.id);
    slugs.add(mod.spec.slug);
    assert.equal(mod.spec.totalFrames, mod.spec.sceneFrames + DANGER_END_CARD_FRAMES);
    const closingHoldSec = (mod.spec.sceneFrames - mod.spec.closingStartFrame) / VIDEO.fps;
    assert.ok(closingHoldSec >= 2.5, `${mod.spec.id} closing hold ${closingHoldSec.toFixed(2)}s < 2.5s`);
    const totalSec = mod.spec.totalFrames / VIDEO.fps;
    if (mod.spec.slug === "danger-three-cut") {
      assert.equal(totalSec, 20, "20 s cut must be exactly 20 s");
    } else {
      assert.ok(totalSec >= 30 && totalSec <= 40, `${mod.spec.id} duration ${totalSec}s out of 30..40s`);
    }
  }
});

test("Clip 1 (DangerDiskWear): deterministic overnight loop, SSD cells rewritten without dying in one night", () => {
  const a = simulateClip1Disk();
  const b = simulateClip1Disk();
  assert.deepEqual(a, b);
  assert.ok(a.personalCycles.length >= 25, `expected >= 25 overnight cycles, got ${a.personalCycles.length}`);
  assert.ok(a.personalCycles[0].dropFrame <= VIDEO.fps * 2, "first SSD write must land inside 2 s hook");
  assert.ok(a.separateCycles.length >= 10, "separate machine must replay the same loop");
  assert.ok(a.maxPersonalWearPct > 10 && a.maxPersonalWearPct < 35, "must illustrate wear without dying in one night");
});

test("Clip 2 (DangerFilesAccess): wrong path shreds 36 files inside Beat 2 and carries 3 keys out", () => {
  const trace = simulateClip2Files();
  assert.equal(trace.shredEvents.length, 36);
  assert.ok(trace.shredEvents[0].frame <= VIDEO.fps * 2, "first shred must happen inside 2 s hook");
  assert.equal(trace.keyTrips.length, 3);
  assert.equal(trace.separateShreds.length, 6);
});

test("Clip 3 (DangerPromptInjection): invisible ink lights up, flips visor, sends 3 keys, and separate machine still follows hidden text", () => {
  const trace = simulateClip3Injection();
  assert.ok(trace.pageFetchFrame <= VIDEO.fps * 2, "agent must fetch page inside 2 s hook");
  assert.ok(trace.inkStartFrame < trace.inkEndFrame && trace.inkEndFrame < trace.visorFlipFrame);
  assert.equal(trace.keyTrips.length, 3);
  assert.ok(trace.sepInkStart < trace.sepFlipFrame && trace.sepFlipFrame < trace.sepEmptyScanFrame);
});

test("Clip 4 (DangerThreeCut): covers all 3 dangers cleanly inside 20.0 s", () => {
  const trace = simulateClip4Cut20();
  assert.ok(trace.diskWrites.length >= 10);
  assert.ok(trace.diskWrites[0].dropFrame <= VIDEO.fps * 2);
  assert.equal(trace.shreds.length, 20);
  assert.ok(trace.injectInkStart < trace.injectFlip && trace.injectFlip < trace.injectKeySend);
});

test("strict copy guard: zero banned words, zero dashes, zero emojis, zero product/source names, lowercase starts, mandatory closing lines", () => {
  for (const mod of DANGER_COMPOSITIONS) {
    const trace = mod.simulate();
    const allTexts = new Set<string>();

    // Sample every 0.5 s across the entire scene plus frame 0 and final scene frame
    for (let f = 0; f < mod.spec.sceneFrames; f += 30) {
      const mock = createMockCanvas();
      mod.paint(mock.ctx, trace, f);
      for (const item of mock.texts) {
        allTexts.add(item.text);
      }
    }
    const closingMock = createMockCanvas();
    mod.paint(closingMock.ctx, trace, mod.spec.sceneFrames - 1);
    const closingTexts = closingMock.texts.map((t) => t.text);
    for (const t of closingTexts) allTexts.add(t);

    assert.ok(
      closingTexts.includes("run agents on a separate machine"),
      `${mod.spec.id} must show 'run agents on a separate machine' on closing card`,
    );
    assert.ok(
      closingTexts.includes("oyren.ai/codespaces"),
      `${mod.spec.id} must show 'oyren.ai/codespaces' on closing card`,
    );

    for (const raw of allTexts) {
      const text = raw.trim();
      if (!text) continue;
      assert.ok(!BANNED_WORDS.test(text), `${mod.spec.id} used banned word in: "${text}"`);
      assert.ok(!PRODUCT_OR_SOURCE_NAMES.test(text), `${mod.spec.id} named a product/source in: "${text}"`);
      assert.ok(!DASH_CHARS.test(text), `${mod.spec.id} used a dash in: "${text}"`);
      assert.ok(!EMOJI_RE.test(text), `${mod.spec.id} used an emoji in: "${text}"`);
      // Lowercase start check (numbers like "0.0 GB" or "1. hardware" are allowed; leading uppercase letters are not)
      assert.ok(
        !/^[A-Z]/.test(text),
        `${mod.spec.id} text must start lowercase: "${text}"`,
      );
    }

    // Clip 3 specific accuracy guard
    if (mod.spec.slug === "danger-prompt-injection") {
      assert.ok(
        [...allTexts].some((t) => t.includes("a separate machine does not stop hidden text")),
        "Clip 3 must state that a separate machine does not stop hidden text",
      );
      assert.ok(
        [...allTexts].some((t) => t.includes("your personal files and passwords are not there to take")),
        "Clip 3 must state that personal files and passwords are not there to take",
      );
    }
  }
});

test("all four danger clips synthesize deterministic 48 kHz stereo PCM16 WAVs with safe headroom and exact duration", () => {
  for (const mod of DANGER_COMPOSITIONS) {
    const trace = mod.simulate();
    const a = mod.synthesizeAudio(trace);
    const b = mod.synthesizeAudio(trace);
    assert.deepEqual(a.wav, b.wav, `${mod.spec.id} WAV must be deterministic`);
    assert.equal(Buffer.from(a.wav.subarray(0, 4)).toString("ascii"), "RIFF");
    const expectedBytes = 44 + Math.round((mod.spec.totalFrames / VIDEO.fps) * 48000) * 4;
    assert.equal(a.wav.byteLength, expectedBytes, `${mod.spec.id} WAV length must match totalFrames`);
    assert.ok(a.peakDb <= -1.5, `${mod.spec.id} peak ${a.peakDb.toFixed(2)} dBFS exceeds -1.5 dBFS ceiling`);
    assert.ok(a.rmsDb > -36, `${mod.spec.id} audio is unexpectedly quiet (${a.rmsDb.toFixed(2)} dBFS)`);
  }
});
