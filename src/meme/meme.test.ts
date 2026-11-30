import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OYREN_BRAND } from "../brand/OyrenBrand.tsx";
import { OyrenMemeCornerMarkView } from "./MemeScene.tsx";
import {
  buildMemeRenderPlan,
  buildRemotionArgs,
  parseInlineCaption,
  parseInlineLabel,
  parseMemeCliArgs,
  parseTimestampSec,
} from "../../scripts/meme.mjs";
import {
  activeCaptionsAtSec,
  activeLabelsAtSec,
  boxesOverlap,
  computeMemeLayout,
  fitMemeTextBlock,
  isBoxWithinSafeZone,
  paintMemeOverlay,
} from "./layout.ts";
import {
  calculateMemeImageMetadata,
  calculateMemeVideoMetadata,
  DEFAULT_MEME_IMAGE_PROPS,
  DEFAULT_MEME_VIDEO_PROPS,
  getMemeSafeZone,
  MEME_FONT_FAMILY,
  MEME_SHAPES,
  type MemeCorner,
  type MemeShape,
} from "./types.ts";

const MEME_DIR = resolve(fileURLToPath(new URL(".", import.meta.url)));
const ALL_SHAPES: readonly MemeShape[] = ["vertical", "square", "wide"];
const ALL_CORNERS: readonly MemeCorner[] = ["tl", "tr", "bl", "br"];

function createRecordingCanvasContext() {
  const ops: string[] = [];
  let font = "400 40px sans-serif";
  const ctx = {
    get font() {
      return font;
    },
    set font(v: string) {
      font = v;
    },
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineJoin: "miter",
    lineCap: "butt",
    miterLimit: 10,
    textAlign: "left",
    textBaseline: "alphabetic",
    clearRect(x: number, y: number, w: number, h: number) {
      ops.push(`clear:${x},${y},${w},${h}`);
    },
    save() {
      ops.push("save");
    },
    restore() {
      ops.push("restore");
    },
    beginPath() {
      ops.push("begin");
    },
    roundRect(x: number, y: number, w: number, h: number) {
      ops.push(`rrect:${Math.round(x)},${Math.round(y)},${Math.round(w)},${Math.round(h)}`);
    },
    moveTo(x: number, y: number) {
      ops.push(`move:${Math.round(x)},${Math.round(y)}`);
    },
    lineTo(x: number, y: number) {
      ops.push(`line:${Math.round(x)},${Math.round(y)}`);
    },
    arc(x: number, y: number, r: number) {
      ops.push(`arc:${Math.round(x)},${Math.round(y)},${Math.round(r)}`);
    },
    fill() {
      ops.push("fill");
    },
    stroke() {
      ops.push("stroke");
    },
    strokeText(text: string, x: number, y: number) {
      ops.push(`stext:${text}@${Math.round(x)},${Math.round(y)}`);
    },
    fillText(text: string, x: number, y: number) {
      ops.push(`ftext:${text}@${Math.round(x)},${Math.round(y)}`);
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, ops };
}

test("open meme font Anton and its SIL OFL 1.1 licence are bundled beside anton.css", () => {
  const fontPath = join(MEME_DIR, "fonts", "Anton-Regular.ttf");
  const licensePath = join(MEME_DIR, "fonts", "OFL.txt");
  const cssPath = join(MEME_DIR, "fonts", "anton.css");
  assert.ok(existsSync(fontPath), "Anton-Regular.ttf missing");
  assert.ok(existsSync(licensePath), "OFL.txt missing");
  assert.ok(existsSync(cssPath), "anton.css missing");
  const licenseText = readFileSync(licensePath, "utf8");
  assert.ok(licenseText.includes("SIL OPEN FONT LICENSE Version 1.1"));
  const cssText = readFileSync(cssPath, "utf8");
  assert.ok(cssText.includes(`"${MEME_FONT_FAMILY}"`));
});

test("each shape produces exact dimensions and safe margins for MemeImage and MemeVideo", () => {
  const expected: Record<MemeShape, [number, number]> = {
    vertical: [1080, 1920],
    square: [1080, 1080],
    wide: [1920, 1080],
  };

  for (const shape of ALL_SHAPES) {
    const [w, h] = expected[shape];
    const imgMeta = calculateMemeImageMetadata({
      props: { ...DEFAULT_MEME_IMAGE_PROPS, shape },
    });
    assert.equal(imgMeta.width, w);
    assert.equal(imgMeta.height, h);
    assert.equal(imgMeta.durationInFrames, 1);

    const vidMeta = calculateMemeVideoMetadata({
      props: { ...DEFAULT_MEME_VIDEO_PROPS, shape, startSec: 2, endSec: 8, fps: 30 },
    });
    assert.equal(vidMeta.width, w);
    assert.equal(vidMeta.height, h);
    assert.equal(vidMeta.fps, 30);
    assert.equal(vidMeta.durationInFrames, 180);

    const safe = getMemeSafeZone(shape);
    assert.ok(safe.left > 0 && safe.right < w);
    assert.ok(safe.top > 0 && safe.bottom < h);
    if (shape === "vertical") {
      assert.ok(safe.top >= 220, "vertical top margin must clear Instagram/Threads header");
      assert.ok(safe.bottom <= 1560, "vertical bottom margin must clear Reels/Threads footer");
    }
  }
});

test("text auto-fit keeps short, long, and unbroken strings strictly inside safe bounds on every shape", () => {
  const samples = [
    { top: "7:00 AM.", bottom: "Disk 100% full." },
    {
      top: "Left the coding agent running overnight because the test suite was almost green",
      bottom: "Woke up to 14 retry folders, zero free disk space, and the same failing assertion",
    },
    {
      top: "superlongunbrokentokenwithoutspaces_0123456789_abcdefghijklmnop",
      bottom: "Line one\\nLine two\\nLine three",
    },
  ];

  for (const shape of ALL_SHAPES) {
    const safe = getMemeSafeZone(shape);
    for (const style of ["outline", "box"] as const) {
      for (const sample of samples) {
        for (const corner of ALL_CORNERS) {
          const layout = computeMemeLayout({
            shape,
            top: sample.top,
            bottom: sample.bottom,
            style,
            watermark: true,
            watermarkCorner: corner,
          });
          assert.equal(
            layout.allFit,
            true,
            `Expected fit for ${shape}/${style}/${corner}: ${JSON.stringify(layout)}`,
          );
          for (const item of layout.items) {
            assert.ok(isBoxWithinSafeZone(item.box, safe));
            assert.ok(item.block.fontSize >= 16);
          }
          assert.ok(layout.watermark !== null);
          assert.ok(isBoxWithinSafeZone(layout.watermark.box, safe));
        }
      }
    }
  }
});

test("fitMemeTextBlock reduces font size smoothly as copy gets longer", () => {
  const shortBlock = fitMemeTextBlock({
    text: "Disk full",
    fontFamily: MEME_FONT_FAMILY,
    fontWeight: 400,
    style: "outline",
    maxWidth: 900,
    maxHeight: 280,
    maxSize: 84,
    minSize: 32,
  });
  const longBlock = fitMemeTextBlock({
    text: "Started one small cleanup task at midnight and woke up to sixteen build caches and zero bytes free",
    fontFamily: MEME_FONT_FAMILY,
    fontWeight: 400,
    style: "outline",
    maxWidth: 900,
    maxHeight: 280,
    maxSize: 84,
    minSize: 32,
  });
  assert.ok(shortBlock.fontSize >= longBlock.fontSize);
  assert.ok(shortBlock.width <= 900 && longBlock.width <= 900);
  assert.ok(shortBlock.height <= 280 && longBlock.height <= 280);
});

test("timed captions and object labels clamp inside safe zones and never overlap", () => {
  const captions = [
    { startSec: 0, endSec: 3, text: "11:45 PM: one quick refactor", position: "bottom" as const },
    { startSec: 3, endSec: 6, text: "7:00 AM: fourteen open branches", position: "bottom" as const },
  ];
  assert.equal(activeCaptionsAtSec(captions, 0.5).length, 1);
  assert.equal(activeCaptionsAtSec(captions, 3.0)[0]?.text, "7:00 AM: fourteen open branches");
  assert.equal(activeCaptionsAtSec(captions, 6.0).length, 0);

  const labels = [
    { x: 0.02, y: 0.02, text: "Edge-clamped object label", theme: "light" as const },
    { x: 0.5, y: 0.5, text: "Same spot A", theme: "dark" as const },
    { x: 0.5, y: 0.5, text: "Same spot B", theme: "dark" as const },
    { x: 0.5, y: 0.65, text: "Timed label", startSec: 2, endSec: 5 },
  ];
  assert.equal(activeLabelsAtSec(labels, 1.0).length, 3);
  assert.equal(activeLabelsAtSec(labels, 3.0).length, 4);

  for (const shape of ALL_SHAPES) {
    const layout = computeMemeLayout({
      shape,
      captions,
      labels,
      watermark: true,
      watermarkCorner: "br",
      timeSec: 3.5,
    });
    assert.equal(layout.allFit, true, `Overlap or overflow on ${shape}`);
    const edgeItem = layout.items.find((i) => i.block.text === "Edge-clamped object label");
    assert.ok(edgeItem?.pointer, "Edge-clamped label should draw a pointer to its anchor");
    const allBoxes = [
      ...layout.items.map((i) => i.box),
      ...(layout.watermark ? [layout.watermark.box] : []),
    ];
    for (let i = 0; i < allBoxes.length; i++) {
      for (let j = i + 1; j < allBoxes.length; j++) {
        assert.equal(boxesOverlap(allBoxes[i]!, allBoxes[j]!, 0), false);
      }
    }
  }
});

test("paintMemeOverlay is deterministic across repeated runs", () => {
  const layout = computeMemeLayout({
    shape: "square",
    top: "Works on my machine",
    bottom: "Until the lid closes",
    labels: [{ x: 0.1, y: 0.1, text: "Local disk" }],
    style: "outline",
    watermark: true,
  });
  const a = createRecordingCanvasContext();
  const b = createRecordingCanvasContext();
  paintMemeOverlay(a.ctx, layout);
  paintMemeOverlay(b.ctx, layout);
  assert.ok(a.ops.length > 5);
  assert.deepEqual(a.ops, b.ops);
});

test("CLI parser builds deterministic plans for photos, videos, JSON specs, and audio flags", () => {
  assert.equal(parseTimestampSec("12.5"), 12.5);
  assert.equal(parseTimestampSec("1:05.5"), 65.5);
  assert.equal(parseTimestampSec("0:01:10"), 70);

  const cap = parseInlineCaption("0-3.5@top:11:45 PM: one quick fix");
  assert.deepEqual(cap, {
    startSec: 0,
    endSec: 3.5,
    text: "11:45 PM: one quick fix",
    position: "top",
  });

  const lbl = parseInlineLabel("0.5,0.4@1-4:Open laptop");
  assert.deepEqual(lbl, {
    x: 0.5,
    y: 0.4,
    text: "Open laptop",
    startSec: 1,
    endSec: 4,
    theme: "dark",
  });

  const genDir = resolve(MEME_DIR, "../../public/generated");
  mkdirSync(genDir, { recursive: true });
  const tmp = mkdtempSync(join(genDir, ".meme-cli-test-"));
  try {
    const captionsFile = join(tmp, "captions.json");
    const labelsFile = join(tmp, "labels.json");
    writeFileSync(
      captionsFile,
      JSON.stringify([{ startSec: 0, endSec: 2.5, text: "Beat one", position: "bottom" }]),
    );
    writeFileSync(
      labelsFile,
      JSON.stringify([{ x: 0.4, y: 0.6, text: "Laptop lid", theme: "light" }]),
    );

    // Photo plan
    const imgParsed = parseMemeCliArgs([
      "--src",
      "photo.jpg",
      "--top",
      "Top line",
      "--bottom",
      "Bottom line",
      "--shape",
      "square",
      "--fit",
      "pad",
      "--labels",
      labelsFile,
      "--watermark",
      "--out",
      "out/sample.png",
    ]);
    const imgPlan = buildMemeRenderPlan(imgParsed, tmp);
    assert.equal(imgPlan.composition, "MemeImage");
    assert.equal(imgPlan.imageFormat, "png");
    assert.equal(imgPlan.props.shape, "square");
    assert.equal(imgPlan.props.fit, "pad");
    assert.equal(imgPlan.props.watermark, true);
    assert.equal(imgPlan.props.labels?.length, 1);
    const imgCli = buildRemotionArgs("remotion-cli.js", imgPlan, "props.json");
    assert.equal(imgCli[1], "still");
    assert.ok(imgCli.includes("--image-format=png"));

    // Video plan with audio dropped and timed captions
    const vidParsed = parseMemeCliArgs([
      "--src",
      "clip.mp4",
      "--start",
      "4",
      "--end",
      "10",
      "--shape",
      "vertical",
      "--audio",
      "drop",
      "--captions",
      captionsFile,
      "--out",
      "out/sample.mp4",
    ]);
    const vidPlan = buildMemeRenderPlan(vidParsed, tmp);
    assert.equal(vidPlan.composition, "MemeVideo");
    assert.equal(vidPlan.props.startSec, 4);
    assert.equal(vidPlan.props.endSec, 10);
    assert.equal(vidPlan.props.audio, "drop");
    assert.equal(vidPlan.props.captions?.length, 1);
    const vidCli = buildRemotionArgs("remotion-cli.js", vidPlan, "props.json");
    assert.equal(vidCli[1], "render");
    assert.ok(vidCli.includes("--muted"));
    assert.ok(vidCli.includes("--codec=h264"));
    assert.ok(vidCli.includes("--audio-codec=aac"));

    // Omitted text flags explicitly emit empty strings/arrays so Studio defaultProps never leak into CLI renders
    const labelsOnlyPlan = buildMemeRenderPlan(
      parseMemeCliArgs(["--src", "photo.jpg", "--labels", labelsFile, "--out", "out/labels.jpg"]),
      tmp,
    );
    assert.equal(labelsOnlyPlan.props.top, "");
    assert.equal(labelsOnlyPlan.props.bottom, "");
    assert.equal(labelsOnlyPlan.props.labels?.length, 1);

    const topOnlyVidPlan = buildMemeRenderPlan(
      parseMemeCliArgs(["--src", "clip.mp4", "--top", "Only top", "--out", "out/top.mp4"]),
      tmp,
    );
    assert.equal(topOnlyVidPlan.props.bottom, "");
    assert.deepEqual(topOnlyVidPlan.props.captions, []);
    assert.deepEqual(topOnlyVidPlan.props.labels, []);

    // Timed captions rejected on image outputs
    assert.throws(() =>
      buildMemeRenderPlan(
        parseMemeCliArgs(["--src", "photo.jpg", "--captions", captionsFile, "--out", "out/bad.png"]),
        tmp,
      ),
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("MEME_SHAPES matches standard vertical, square, and wide social dimensions", () => {
  assert.deepEqual(MEME_SHAPES.vertical, { width: 1080, height: 1920 });
  assert.deepEqual(MEME_SHAPES.square, { width: 1080, height: 1080 });
  assert.deepEqual(MEME_SHAPES.wide, { width: 1920, height: 1080 });
});

test("OyrenMemeCornerMarkView reuses OYREN_BRAND url and lime accent across every shape and corner", () => {
  for (const shape of ALL_SHAPES) {
    const { width, height } = MEME_SHAPES[shape];
    for (const corner of ALL_CORNERS) {
      const html = renderToStaticMarkup(
        createElement(OyrenMemeCornerMarkView, { shape, width, height, corner }),
      );
      assert.ok(html.includes(OYREN_BRAND.url));
      assert.ok(html.includes(OYREN_BRAND.lime));
    }
  }
});
