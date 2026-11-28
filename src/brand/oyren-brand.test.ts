import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  OYREN_BRAND,
  OYREN_END_CARD_FRAMES,
  oyrenEndCardAudioVolume,
  OyrenBrandLayerView,
  OyrenRepoEndCardView,
  OyrenWordmark,
  WORDMARK_PATHS,
} from "./OyrenBrand.tsx";

const base = { fps: 60, durationInFrames: 60 * 43 };
const html = (extra: object) => renderToStaticMarkup(createElement(OyrenBrandLayerView, { ...base, ...extra } as never));
const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;

test("the wordmark is the official logo: a lime O and four white letters", () => {
  assert.equal(WORDMARK_PATHS.length, 5);
  assert.equal(WORDMARK_PATHS[0]?.fill, "#c8ff00");
  assert.ok(WORDMARK_PATHS.slice(1).every((p) => p.fill === "#ffffff"));
  const svg = renderToStaticMarkup(createElement(OyrenWordmark, { height: 50 }));
  assert.ok(svg.includes('viewBox="0 0 595.49 66.93"'));
  assert.equal(count(svg, "<path"), 5);
});

test("the first frame shows the top wordmark and the plain url, not the closing pill or end card", () => {
  const out = html({ frame: 0 });
  assert.equal(count(out, "<svg"), 1);
  assert.ok(out.includes(OYREN_BRAND.url));
  assert.ok(!out.includes(OYREN_BRAND.ctaLead));
  assert.ok(!out.includes(OYREN_BRAND.repoSlug));
});

test("the CTA window before the end card shows the closing pill with a second wordmark", () => {
  const ctaFrame = base.durationInFrames - OYREN_END_CARD_FRAMES - 30;
  const out = html({ frame: ctaFrame });
  assert.equal(count(out, "<svg"), 2);
  assert.ok(out.includes(OYREN_BRAND.ctaLead));
  assert.ok(!out.includes(OYREN_BRAND.repoSlug));
});

test("the final 3 seconds show the shared repository end card after the pill", () => {
  const out = html({ frame: base.durationInFrames - 1 });
  assert.equal(count(out, "<svg"), 1);
  assert.ok(out.includes(OYREN_BRAND.repoSlug));
  assert.ok(out.includes(OYREN_BRAND.repoUrl));
  assert.ok(out.includes(OYREN_BRAND.attribution));
  assert.ok(!out.toLowerCase().includes("find the code for this clip"));
  assert.ok(!out.toLowerCase().includes("get the code for this animation"));
});

test("the standalone repository end card renders the wordmark and exact copy", () => {
  const out = renderToStaticMarkup(createElement(OyrenRepoEndCardView, { frame: 60, showWordmark: true }));
  assert.equal(count(out, "<svg"), 1);
  assert.ok(out.includes("oyren-ai/animations"));
  assert.ok(out.includes("github.com/oyren-ai/animations"));
  assert.ok(out.includes("Built with Oyren · oyren.ai"));
  assert.ok(!out.toLowerCase().includes("find the code"));
});

test("endCardSeconds: 0 preserves pill-only behavior on the last frame", () => {
  const out = html({ frame: base.durationInFrames - 1, endCardSeconds: 0 });
  assert.equal(count(out, "<svg"), 2);
  assert.ok(out.includes(OYREN_BRAND.ctaLead));
  assert.ok(!out.includes(OYREN_BRAND.repoSlug));
});

test("footer false with endCardSeconds 0 keeps only the top wordmark on every frame", () => {
  for (const frame of [0, 600, base.durationInFrames - 1]) {
    const out = html({ frame, footer: false, endCardSeconds: 0 });
    assert.equal(count(out, "<svg"), 1);
    assert.ok(!out.includes(OYREN_BRAND.url));
    assert.ok(!out.includes(OYREN_BRAND.ctaLead));
  }
});

test("audio volume stays at 1 before the end card and fades smoothly to 0 under the card", () => {
  const endCardStart = base.durationInFrames - OYREN_END_CARD_FRAMES;
  assert.equal(oyrenEndCardAudioVolume(0, base.fps, base.durationInFrames), 1);
  assert.equal(oyrenEndCardAudioVolume(endCardStart, base.fps, base.durationInFrames), 1);
  const midFade = oyrenEndCardAudioVolume(endCardStart + 60, base.fps, base.durationInFrames);
  assert.ok(midFade > 0.1 && midFade < 0.9, `expected smooth mid-fade, got ${midFade}`);
  assert.equal(oyrenEndCardAudioVolume(base.durationInFrames - 1, base.fps, base.durationInFrames), 0);
});

test("the layer is deterministic and centred (symmetric rows, no horizontal offsets)", () => {
  assert.equal(html({ frame: 777 }), html({ frame: 777 }));
  const out = html({ frame: 0 });
  assert.ok(out.includes("left:0;right:0"));
  assert.ok(out.includes("justify-content:center"));
});
