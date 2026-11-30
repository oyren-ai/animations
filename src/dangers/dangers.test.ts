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
import { DANGER_LAYOUT } from "./world.ts";

const BANNED_WORDS = /\b(secure|security|safe|safely|safety|sandbox|sandboxed|sandboxing|isolated|isolation|isolate|protected|protection|protect)\b/i;
const PRODUCT_OR_SOURCE_NAMES = /\b(claude|codex|cursor|copilot|windsurf|openai|anthropic|perplexity|comet|sandisk|western digital|samsung|kingston|crucial|willison|brave|macos|windows|replit)\b/i;
const DASH_CHARS = /[-–—]/;
const EMOJI_RE = /\p{Extended_Pictographic}/u;

function parseFontPx(font: string): number {
  const m = /(\d+(?:\.\d+)?)px/.exec(font);
  return m ? Number(m[1]) : 0;
}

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

test("Clip 1 (DangerDisk): deterministic disk-fill from 60% to 100%, visible bounce/crawl payoff, no overstated wear numbers", () => {
  const a = simulateClip1Disk();
  const b = simulateClip1Disk();
  assert.deepEqual(a, b);
  assert.equal(a.spec.slug, "danger-disk");
  assert.equal(a.personalCycles.length, 16, "16 blocks fill disk from 60% (24/40) to 100% (40/40)");
  assert.ok(a.personalCycles[0].dropFrame <= VIDEO.fps * 2, "first block must land inside 2 s hook");
  assert.ok(a.diskFullFrame < a.buildBounceStart && a.buildBounceEnd < a.docBounceStart && a.docBounceEnd <= a.crawlStartFrame);
  assert.equal(a.separateCycles.length, 12, "separate machine must fill its own cloud disk");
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

test("Clip 4 (DangerThreeCut): covers disk-full, wrong path, and hidden text cleanly inside 20.0 s", () => {
  const trace = simulateClip4Cut20();
  assert.equal(trace.diskFills.length, 12);
  assert.ok(trace.diskFills[0].dropFrame <= VIDEO.fps * 2);
  assert.ok(trace.diskFullFrame < trace.docBounceStart);
  assert.equal(trace.shreds.length, 20);
  assert.ok(trace.injectInkStart < trace.injectFlip && trace.injectFlip < trace.injectKeySend);
});

test("strict copy & phone-legibility guard: >=30px explanatory lines, >=26px counter labels, no wear %, zero banned words/dashes/emojis", () => {
  for (const mod of DANGER_COMPOSITIONS) {
    const trace = mod.simulate();
    const allTexts = new Set<string>();

    for (let f = 0; f < mod.spec.sceneFrames; f += 30) {
      const mock = createMockCanvas();
      mod.paint(mock.ctx, trace, f);

      for (const item of mock.texts) {
        const text = item.text.trim();
        if (!text) continue;
        allTexts.add(text);
        const px = parseFontPx(item.font);

        // Enforce Revision 7a phone legibility:
        // 1. Header zone (170..hudTop): every line >= 30 px (transformed tiny block icons sit at local y=0)
        if (item.y >= 170 && item.y < DANGER_LAYOUT.hudTop) {
          assert.ok(px >= 30, `${mod.spec.id} f=${f} header text "${text}" is ${px}px (< 30px)`);
        }
        // 2. HUD strip (hudTop..stageTop): counter labels & values strictly >= 26 px
        if (item.y >= DANGER_LAYOUT.hudTop && item.y < DANGER_LAYOUT.stageTop) {
          assert.ok(px >= 26, `${mod.spec.id} f=${f} HUD text "${text}" is ${px}px (< 26px)`);
        }
        // 3. Bottom explanatory/command/webpage card (cardTop..1680): EVERY line strictly >= 30 px
        if (item.y >= DANGER_LAYOUT.cardTop && item.y <= 1680) {
          assert.ok(px >= 30, `${mod.spec.id} f=${f} bottom card text "${text}" is ${px}px (< 30px)`);
        }
        // 4. Closing overlay lines (transformed local y near -40 / 1): >= 38 px
        if (text === "run agents on a separate machine" || text === "oyren.ai/codespaces") {
          assert.ok(px >= 38, `${mod.spec.id} f=${f} closing text "${text}" is ${px}px (< 38px)`);
        }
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
      assert.ok(!/^[A-Z]/.test(text), `${mod.spec.id} text must start lowercase: "${text}"`);
      assert.ok(!/\bwear\b.*\d+%|\bssd wear\b/i.test(text), `${mod.spec.id} must not show an SSD wear % metric: "${text}"`);
      assert.ok(!/\bGB\b/.test(text), `${mod.spec.id} must not pair a GB write figure with wear: "${text}"`);
    }

    if (mod.spec.slug === "danger-disk") {
      assert.ok([...allTexts].some((t) => t.includes("none of it lands on your own disk")), "Clip 1 Beat 3 must use exact wording");
      assert.ok(
        [...allTexts].some((t) => t.includes("every write also uses a little")) &&
          [...allTexts].some((t) => t.includes("of an ssd's limited write life")),
        "Clip 1 must include quiet unquantified wear note",
      );
      assert.ok([...allTexts].some((t) => t.includes("a full disk stops more than the build")), "Clip 1 must include full-disk consequence line");
    }

    if (mod.spec.slug === "danger-prompt-injection") {
      assert.ok([...allTexts].some((t) => t.includes("a separate machine does not")), "Clip 3 must state separate machine does not stop hidden instructions");
      assert.ok([...allTexts].some((t) => t.includes("personal files and keys are not there")), "Clip 3 must state personal files and keys are not there");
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
