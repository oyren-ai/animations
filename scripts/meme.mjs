#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".bmp"]);
const VIDEO_EXTS = new Set([".mp4", ".mov", ".webm", ".mkv", ".m4v"]);
const SHAPES = new Set(["vertical", "square", "wide"]);
const FITS = new Set(["crop", "pad"]);
const STYLES = new Set(["outline", "box"]);
const AUDIO_MODES = new Set(["keep", "drop"]);
const CORNERS = new Set(["tl", "tr", "bl", "br"]);

const CAPTION_RE =
  /^\s*([0-9]+(?:\.[0-9]+)?(?::[0-9]+(?:\.[0-9]+)?){0,2})\s*-\s*([0-9]+(?:\.[0-9]+)?(?::[0-9]+(?:\.[0-9]+)?){0,2})(?:@(top|center|bottom))?\s*:\s*([\s\S]+?)\s*$/;

const LABEL_RE =
  /^\s*([0-9]+(?:\.[0-9]+)?)\s*,\s*([0-9]+(?:\.[0-9]+)?)(?:@([0-9]+(?:\.[0-9]+)?)\s*-\s*([0-9]+(?:\.[0-9]+)?))?\s*:\s*([\s\S]+?)\s*$/;

export function parseTimestampSec(value) {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) throw new RangeError(`Invalid timestamp: ${value}`);
    return value;
  }
  const raw = String(value).trim();
  if (!raw.includes(":")) {
    const secs = Number(raw);
    if (!Number.isFinite(secs) || secs < 0) throw new RangeError(`Invalid timestamp: ${value}`);
    return secs;
  }
  const parts = raw.split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) {
    throw new RangeError(`Invalid timestamp: ${value}`);
  }
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  throw new RangeError(`Invalid timestamp: ${value}`);
}

export function parseInlineCaption(raw, defaultPos = "bottom") {
  const m = CAPTION_RE.exec(raw);
  if (!m) {
    throw new Error(
      `Invalid --caption ${JSON.stringify(raw)}. Expected 'START-END[@top|center|bottom]:TEXT'.`,
    );
  }
  const startSec = parseTimestampSec(m[1]);
  const endSec = parseTimestampSec(m[2]);
  if (endSec <= startSec) {
    throw new Error(`Caption end (${endSec}) must be greater than start (${startSec})`);
  }
  return { startSec, endSec, text: m[4], position: m[3] ?? defaultPos };
}

export function parseInlineLabel(raw, defaultTheme = "dark") {
  const m = LABEL_RE.exec(raw);
  if (!m) {
    throw new Error(
      `Invalid --label ${JSON.stringify(raw)}. Expected 'X,Y[@START-END]:TEXT'.`,
    );
  }
  const x = Number(m[1]);
  const y = Number(m[2]);
  const startSec = m[3] !== undefined ? Number(m[3]) : undefined;
  const endSec = m[4] !== undefined ? Number(m[4]) : undefined;
  if (startSec !== undefined && endSec !== undefined && endSec <= startSec) {
    throw new Error(`Label end (${endSec}) must be greater than start (${startSec})`);
  }
  return {
    x,
    y,
    text: m[5],
    ...(startSec !== undefined ? { startSec, endSec } : {}),
    theme: defaultTheme,
  };
}

function normalizeCaptionsArray(items) {
  if (!Array.isArray(items)) throw new Error("Captions JSON must be an array.");
  return items.map((item) => {
    const startSec = parseTimestampSec(item.startSec ?? item.start);
    const endSec = parseTimestampSec(item.endSec ?? item.end);
    if (endSec <= startSec) {
      throw new Error(`Caption end (${endSec}) must be greater than start (${startSec})`);
    }
    return {
      startSec,
      endSec,
      text: String(item.text),
      position: item.position ?? "bottom",
    };
  });
}

function normalizeLabelsArray(items) {
  if (!Array.isArray(items)) throw new Error("Labels JSON must be an array.");
  return items.map((item) => {
    const startRaw = item.startSec ?? item.start;
    const endRaw = item.endSec ?? item.end;
    const startSec = startRaw !== undefined ? parseTimestampSec(startRaw) : undefined;
    const endSec = endRaw !== undefined ? parseTimestampSec(endRaw) : undefined;
    return {
      x: Number(item.x),
      y: Number(item.y),
      text: String(item.text),
      ...(startSec !== undefined ? { startSec } : {}),
      ...(endSec !== undefined ? { endSec } : {}),
      ...(item.theme ? { theme: item.theme } : {}),
      ...(item.maxWidthFrac !== undefined ? { maxWidthFrac: Number(item.maxWidthFrac) } : {}),
    };
  });
}

export function parseMemeCliArgs(argv) {
  const args = argv[0] === "--" ? argv.slice(1) : [...argv];
  const opts = {
    captionsInline: [],
    labelsInline: [],
    help: false,
  };

  const nextValue = (i, flag) => {
    const val = args[i + 1];
    if (val === undefined) throw new Error(`Missing value for ${flag}`);
    return val;
  };

  for (let i = 0; i < args.length; i++) {
    const raw = args[i];
    if (raw === "-h" || raw === "--help") {
      opts.help = true;
      continue;
    }
    const eq = raw.indexOf("=");
    const flag = eq >= 0 ? raw.slice(0, eq) : raw;
    const take = () => (eq >= 0 ? raw.slice(eq + 1) : nextValue(i++, flag));

    switch (flag) {
      case "--src":
      case "-i":
        opts.src = take();
        break;
      case "--out":
      case "-o":
        opts.out = take();
        break;
      case "--shape":
        opts.shape = take();
        break;
      case "--fit":
        opts.fit = take();
        break;
      case "--crop-x":
        opts.cropX = Number(take());
        break;
      case "--crop-y":
        opts.cropY = Number(take());
        break;
      case "--pad-color":
        opts.padColor = take();
        break;
      case "--top":
        opts.top = take();
        break;
      case "--bottom":
        opts.bottom = take();
        break;
      case "--style":
        opts.style = take();
        break;
      case "--caption-style":
        opts.captionStyle = take();
        break;
      case "--label-theme":
        opts.labelTheme = take();
        break;
      case "--uppercase":
        opts.uppercase = true;
        break;
      case "--start":
        opts.startSec = parseTimestampSec(take());
        break;
      case "--end":
        opts.endSec = parseTimestampSec(take());
        break;
      case "--duration":
        opts.durationSec = Number(take());
        break;
      case "--fps":
        opts.fps = Number(take());
        break;
      case "--audio":
        opts.audio = take();
        break;
      case "--watermark":
        opts.watermark = true;
        break;
      case "--watermark-corner":
        opts.watermarkCorner = take();
        break;
      case "--captions":
        opts.captionsFile = take();
        break;
      case "--caption":
        opts.captionsInline.push(take());
        break;
      case "--labels":
        opts.labelsFile = take();
        break;
      case "--label":
        opts.labelsInline.push(take());
        break;
      case "--spec":
        opts.specFile = take();
        break;
      case "--crf":
        opts.crf = Number(take());
        break;
      case "--jpeg-quality":
        opts.jpegQuality = Number(take());
        break;
      default:
        throw new Error(`Unknown option: ${raw}`);
    }
  }

  return opts;
}

export function buildMemeRenderPlan(parsed, cwd = process.cwd()) {
  let spec = {};
  if (parsed.specFile) {
    const specPath = resolve(cwd, parsed.specFile);
    spec = JSON.parse(readFileSync(specPath, "utf8"));
  }

  const srcRaw = parsed.src ?? spec.src;
  const outRaw = parsed.out ?? spec.out;
  if (!srcRaw) throw new Error("Missing required --src <file>.");
  if (!outRaw) throw new Error("Missing required --out <file>.");

  const shape = parsed.shape ?? spec.shape ?? "vertical";
  if (!SHAPES.has(shape)) throw new Error(`Invalid --shape ${shape}. Use vertical, square, or wide.`);

  const fit = parsed.fit ?? spec.fit ?? "crop";
  if (!FITS.has(fit)) throw new Error(`Invalid --fit ${fit}. Use crop or pad.`);

  const style = parsed.style ?? spec.style ?? "outline";
  if (!STYLES.has(style)) throw new Error(`Invalid --style ${style}. Use outline or box.`);

  const captionStyle = parsed.captionStyle ?? spec.captionStyle ?? "box";
  if (!STYLES.has(captionStyle)) throw new Error(`Invalid --caption-style ${captionStyle}. Use outline or box.`);

  const audio = parsed.audio ?? spec.audio ?? "keep";
  if (!AUDIO_MODES.has(audio)) throw new Error(`Invalid --audio ${audio}. Use keep or drop.`);

  const watermarkCorner = parsed.watermarkCorner ?? spec.watermarkCorner ?? "br";
  if (!CORNERS.has(watermarkCorner)) {
    throw new Error(`Invalid --watermark-corner ${watermarkCorner}. Use tl, tr, bl, or br.`);
  }

  const srcExt = extname(srcRaw).toLowerCase();
  const mediaKind = IMAGE_EXTS.has(srcExt)
    ? "image"
    : VIDEO_EXTS.has(srcExt)
      ? "video"
      : null;
  if (!mediaKind) {
    throw new Error(`Unsupported source extension ${srcExt}. Use PNG/JPG/WebP or MP4/MOV/WebM.`);
  }

  const outExt = extname(outRaw).toLowerCase();
  let outputKind;
  let imageFormat;
  if (outExt === ".mp4") {
    outputKind = "video";
  } else if (outExt === ".png") {
    outputKind = "image";
    imageFormat = "png";
  } else if (outExt === ".jpg" || outExt === ".jpeg") {
    outputKind = "image";
    imageFormat = "jpeg";
  } else {
    throw new Error(`Unsupported output extension ${outExt}. Use .png, .jpg, .jpeg, or .mp4.`);
  }

  const captions = [
    ...(spec.captions ? normalizeCaptionsArray(spec.captions) : []),
    ...(parsed.captionsFile
      ? normalizeCaptionsArray(JSON.parse(readFileSync(resolve(cwd, parsed.captionsFile), "utf8")))
      : []),
    ...parsed.captionsInline.map((c) => parseInlineCaption(c)),
  ];

  const defaultLabelTheme = parsed.labelTheme ?? spec.labelTheme ?? "dark";
  const labels = [
    ...(spec.labels ? normalizeLabelsArray(spec.labels) : []),
    ...(parsed.labelsFile
      ? normalizeLabelsArray(JSON.parse(readFileSync(resolve(cwd, parsed.labelsFile), "utf8")))
      : []),
    ...parsed.labelsInline.map((l) => parseInlineLabel(l, defaultLabelTheme)),
  ];

  if (outputKind === "image" && captions.length > 0) {
    throw new Error("Timed captions require an .mp4 video output.");
  }

  const startSec = parsed.startSec ?? (spec.startSec !== undefined ? parseTimestampSec(spec.startSec) : undefined);
  const endSec = parsed.endSec ?? (spec.endSec !== undefined ? parseTimestampSec(spec.endSec) : undefined);
  if (startSec !== undefined && endSec !== undefined && endSec <= startSec) {
    throw new Error(`--end (${endSec}) must be greater than --start (${startSec}).`);
  }

  // Explicitly set top, bottom, labels, and captions so Remotion never merges
  // Studio defaultProps back onto CLI renders when a flag is omitted.
  const props = {
    src: "",
    mediaKind,
    shape,
    fit,
    cropX: parsed.cropX ?? spec.cropX ?? 0.5,
    cropY: parsed.cropY ?? spec.cropY ?? 0.5,
    ...(parsed.padColor ?? spec.padColor ? { padColor: parsed.padColor ?? spec.padColor } : {}),
    top: parsed.top ?? spec.top ?? "",
    bottom: parsed.bottom ?? spec.bottom ?? "",
    labels,
    style,
    uppercase: Boolean(parsed.uppercase ?? spec.uppercase ?? false),
    watermark: Boolean(parsed.watermark ?? spec.watermark ?? false),
    watermarkCorner,
    ...(startSec !== undefined ? { startSec } : {}),
  };

  if (outputKind === "video") {
    props.audio = audio;
    props.fps = parsed.fps ?? spec.fps ?? 30;
    props.captionStyle = captionStyle;
    props.captions = captions;
    if (endSec !== undefined) props.endSec = endSec;
    if (parsed.durationSec ?? spec.durationSec) {
      props.durationSec = Number(parsed.durationSec ?? spec.durationSec);
    }
  }

  return {
    srcAbs: resolve(cwd, srcRaw),
    outAbs: resolve(cwd, outRaw),
    outputKind,
    imageFormat,
    composition: outputKind === "video" ? "MemeVideo" : "MemeImage",
    crf: parsed.crf ?? spec.crf ?? 18,
    jpegQuality: parsed.jpegQuality ?? spec.jpegQuality ?? 92,
    props,
  };
}

function findFfprobeBinary(requireFn) {
  if (process.env.FFPROBE_BIN && existsSync(process.env.FFPROBE_BIN)) {
    return process.env.FFPROBE_BIN;
  }
  const compositorPkgs = [
    "@remotion/compositor-linux-x64-gnu",
    "@remotion/compositor-linux-x64-musl",
    "@remotion/compositor-linux-arm64-gnu",
    "@remotion/compositor-darwin-arm64",
    "@remotion/compositor-darwin-x64",
    "@remotion/compositor-win32-x64-msvc",
  ];
  for (const pkg of compositorPkgs) {
    try {
      const dir = dirname(requireFn.resolve(`${pkg}/package.json`));
      const bin = join(dir, process.platform === "win32" ? "ffprobe.exe" : "ffprobe");
      if (existsSync(bin)) return bin;
    } catch {
      // ignore non-matching platform packages
    }
  }
  return "ffprobe";
}

function probeVideoDurationSec(videoPath, requireFn) {
  const ffprobe = findFfprobeBinary(requireFn);
  const res = spawnSync(
    ffprobe,
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      videoPath,
    ],
    { encoding: "utf8" },
  );
  if (res.status !== 0) return undefined;
  const secs = Number(res.stdout.trim());
  return Number.isFinite(secs) && secs > 0 ? secs : undefined;
}

export function buildRemotionArgs(remotionCli, plan, propsJsonPath) {
  if (plan.outputKind === "image") {
    return [
      remotionCli,
      "still",
      "src/index.ts",
      plan.composition,
      plan.outAbs,
      "--frame=0",
      `--image-format=${plan.imageFormat}`,
      ...(plan.imageFormat === "jpeg" ? [`--jpeg-quality=${plan.jpegQuality}`] : []),
      `--props=${propsJsonPath}`,
      "--concurrency=1",
    ];
  }
  return [
    remotionCli,
    "render",
    "src/index.ts",
    plan.composition,
    plan.outAbs,
    "--codec=h264",
    "--pixel-format=yuv420p",
    "--audio-codec=aac",
    `--crf=${plan.crf}`,
    ...(plan.props.audio === "drop" ? ["--muted"] : []),
    `--props=${propsJsonPath}`,
    "--concurrency=1",
  ];
}

function printHelp() {
  console.log(`Usage:
  pnpm meme --src <file> --out <file> [options]

Options:
  --src <file>                 Source photo (PNG/JPG/WebP) or video (MP4/MOV/WebM)
  --out <file>                 Output photo (.png/.jpg/.jpeg) or video (.mp4)
  --shape <shape>              vertical (1080x1920), square (1080x1080), wide (1920x1080)
  --fit <mode>                 crop (fill, default) or pad (letterbox/pillarbox)
  --crop-x <0..1>              Horizontal crop focus (default: 0.5)
  --crop-y <0..1>              Vertical crop focus (default: 0.5)
  --pad-color <#hex>           Pad background color (default: #080d12)
  --top <text>                 Top meme line
  --bottom <text>              Bottom meme line
  --style <outline|box>        Top/bottom text style (default: outline)
  --caption-style <outline|box> Timed caption style (default: box)
  --uppercase                  Render meme text in UPPERCASE
  --start <sec|MM:SS>          Video start time (or still frame time)
  --end <sec|MM:SS>            Video end time
  --duration <sec>             Video duration when rendering from a still image
  --fps <num>                  Video frame rate (default: 30)
  --audio <keep|drop>          Keep or drop source sound (default: keep)
  --watermark                  Add a small oyren.ai mark in a safe corner
  --watermark-corner <corner>  tl, tr, bl, or br (default: br)
  --captions <file.json>       Timed captions JSON array [{startSec, endSec, text, position?}]
  --caption <START-END:TEXT>   Inline timed caption (repeatable)
  --labels <file.json>         Object labels JSON array [{x, y, text, startSec?, endSec?, theme?}]
  --label <X,Y:TEXT>           Inline object label box (repeatable)
  --label-theme <dark|light>   Default theme for inline --label boxes (default: dark)
  --spec <file.json>           Full JSON spec (CLI flags override spec fields)
`);
}

function runMain() {
  const parsed = parseMemeCliArgs(process.argv.slice(2));
  if (parsed.help) {
    printHelp();
    return;
  }

  const plan = buildMemeRenderPlan(parsed, process.cwd());
  if (!existsSync(plan.srcAbs)) {
    throw new Error(`Source file not found: ${plan.srcAbs}`);
  }

  const require = createRequire(import.meta.url);
  const remotionCli = join(dirname(require.resolve("@remotion/cli/package.json")), "remotion-cli.js");

  if (
    plan.outputKind === "video" &&
    plan.props.mediaKind === "video" &&
    plan.props.endSec === undefined &&
    plan.props.durationSec === undefined
  ) {
    const probed = probeVideoDurationSec(plan.srcAbs, require);
    if (probed !== undefined) {
      plan.props.durationSec = probed;
    }
  }

  const token = `${process.pid}-${randomBytes(4).toString("hex")}`;
  const stageRelDir = join("generated", `.meme-${token}`);
  const stageAbsDir = join(REPO_ROOT, "public", stageRelDir);
  mkdirSync(stageAbsDir, { recursive: true });
  mkdirSync(dirname(plan.outAbs), { recursive: true });

  const cleanFileName = basename(plan.srcAbs).replace(/[^a-zA-Z0-9._-]/g, "_");
  const stagedMediaAbs = join(stageAbsDir, cleanFileName);
  const stagedMediaRel = join(stageRelDir, cleanFileName).split("\\").join("/");
  const propsJsonPath = join(stageAbsDir, "props.json");

  const cleanup = () => {
    try {
      rmSync(stageAbsDir, { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  };

  process.on("SIGINT", () => {
    cleanup();
    process.exit(130);
  });
  process.on("SIGTERM", () => {
    cleanup();
    process.exit(143);
  });

  try {
    try {
      linkSync(plan.srcAbs, stagedMediaAbs);
    } catch {
      copyFileSync(plan.srcAbs, stagedMediaAbs);
    }
    plan.props.src = stagedMediaRel;
    writeFileSync(propsJsonPath, JSON.stringify(plan.props, null, 2) + "\n", "utf8");

    const remotionArgs = buildRemotionArgs(remotionCli, plan, propsJsonPath);
    const result = spawnSync(process.execPath, remotionArgs, {
      cwd: REPO_ROOT,
      stdio: "inherit",
      env: process.env,
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    cleanup();
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  try {
    runMain();
  } catch (err) {
    console.error(`meme error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
