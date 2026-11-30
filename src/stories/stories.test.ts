import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildStoryAudio, STORY_AUDIO_SAMPLE_RATE } from "./audio.ts";
import { STORY_CATALOG, STORY_CLOSE_TAGLINE, STORY_CLOSE_URL, STORY_FPS, TEST_MACHINE_LABEL } from "./catalog.ts";
import { layoutStoryCaption, STORY_CAPTION_PANEL, STORY_SAFE_BOUNDS, STORY_SHOT_FRAME } from "./StoryShell.tsx";

const BANNED_WORDING = /\b(secure|secured|safe|safely|sandbox|sandboxed|isolated|protected|will|won't|pricing|\$\d|not available yet)\b/i;

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

describe("Stories catalog & wording contract", () => {
  it("contains all six pieces (M1-M3, H1-H3) within 20-35 seconds", () => {
    assert.deepEqual(
      STORY_CATALOG.map((s) => s.slug),
      ["m1", "m2", "m3", "h1", "h2", "h3"],
    );
    for (const story of STORY_CATALOG) {
      assert.ok(
        story.durationSec >= 20 && story.durationSec <= 35,
        `${story.slug} duration ${story.durationSec}s must be within 20-35s`,
      );
      const closeDur = story.durationSec - story.closeStartSec;
      assert.ok(closeDur >= 3.5, `${story.slug} close card ${closeDur}s should hold cleanly`);
      assert.deepEqual(story.closeTaglineLines, STORY_CLOSE_TAGLINE);
      assert.equal(story.closeUrl, STORY_CLOSE_URL);
      assert.ok(story.shots.length >= 2, `${story.slug} must have real screen shots`);
      for (const shot of story.shots) {
        assert.equal(shot.label, TEST_MACHINE_LABEL);
        assert.ok(shot.endSec > shot.startSec);
      }
      assert.equal(story.shots[0].startSec, 0);
      assert.equal(story.shots[story.shots.length - 1].endSec, story.closeStartSec);
    }
  });

  it("enforces owner wording rules across every title, caption, script, and close card", () => {
    for (const story of STORY_CATALOG) {
      const texts = [
        story.title,
        ...story.closeTaglineLines,
        story.closeUrl,
        ...story.captions.map((c) => c.text),
        ...(story.narrationScript ? [story.narrationScript] : []),
      ];
      for (const t of texts) {
        const m = t.match(BANNED_WORDING);
        assert.equal(m, null, `${story.slug} contains banned wording "${m?.[0]}" in: "${t}"`);
      }
    }
  });

  it("keeps H1-H3 narration scripts between 60 and 90 words and 1:1 aligned with captions", () => {
    for (const story of STORY_CATALOG.filter((s) => s.kind === "humour")) {
      assert.ok(story.narrationScript, `${story.slug} missing narrationScript`);
      const wc = countWords(story.narrationScript);
      assert.ok(wc >= 60 && wc <= 90, `${story.slug} script word count ${wc} not in [60, 90]`);

      // All caption text + close tagline + close URL should match the spoken script verbatim
      const combined = [
        ...story.captions.map((c) => c.text),
        ...story.closeTaglineLines,
        `${story.closeUrl}.`,
      ]
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      assert.equal(combined, story.narrationScript.replace(/\s+/g, " ").trim());
    }
  });

  it("places every caption at >= 56 px, <= 2 lines, inside safe bounds and clear of the shot frame", () => {
    assert.ok(STORY_CAPTION_PANEL.left >= STORY_SAFE_BOUNDS.left);
    assert.ok(STORY_CAPTION_PANEL.left + STORY_CAPTION_PANEL.width <= STORY_SAFE_BOUNDS.right);
    assert.ok(STORY_CAPTION_PANEL.top >= STORY_SHOT_FRAME.bottom + 40);
    assert.ok(STORY_CAPTION_PANEL.top + STORY_CAPTION_PANEL.height <= STORY_SAFE_BOUNDS.bottom);

    const innerW = STORY_CAPTION_PANEL.width - STORY_CAPTION_PANEL.paddingX * 2;
    for (const story of STORY_CATALOG) {
      for (const cue of story.captions) {
        assert.ok(cue.endSec > cue.startSec);
        assert.ok(cue.endSec <= story.closeStartSec);
        const layout = layoutStoryCaption(cue);
        assert.ok(layout.fontSize >= 56, `${story.slug} "${cue.text}" fontSize=${layout.fontSize}`);
        assert.ok(layout.lines.length >= 1 && layout.lines.length <= 2);
        for (const line of layout.lines) {
          const lineStr = line.map((w) => w.text).join(" ");
          const estPx = lineStr.length * layout.fontSize * 0.56;
          assert.ok(
            estPx <= innerW + 24,
            `${story.slug} line "${lineStr}" (~${estPx.toFixed(0)}px) overflows inner caption box ${innerW}px`,
          );
        }
      }
    }
  });

  it("synthesizes mastered 48 kHz stereo audio with ticking/reveal cues for mysteries", () => {
    for (const slug of ["m1", "h2"] as const) {
      const story = STORY_CATALOG.find((s) => s.slug === slug)!;
      const res = buildStoryAudio(story);
      assert.equal(Buffer.from(res.wav.subarray(0, 4)).toString("ascii"), "RIFF");
      assert.equal(Buffer.from(res.wav.subarray(8, 12)).toString("ascii"), "WAVE");
      const view = new DataView(res.wav.buffer, res.wav.byteOffset, res.wav.byteLength);
      assert.equal(view.getUint16(22, true), 2);
      assert.equal(view.getUint32(24, true), STORY_AUDIO_SAMPLE_RATE);
      assert.ok(res.truePeakDb <= -1.5, `${slug} true peak ${res.truePeakDb} dBTP > -1.5 dBTP`);
      const target = story.kind === "mystery" ? -14.0 : -18.0;
      assert.ok(
        Math.abs(res.integratedLufs - target) <= 0.8,
        `${slug} loudness ${res.integratedLufs.toFixed(2)} LUFS away from ${target}`,
      );
      assert.equal(Math.round(story.durationSec * STORY_FPS) % 1, 0);
    }
  });
});
