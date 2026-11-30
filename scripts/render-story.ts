#!/usr/bin/env node
/**
 * Render one STORIES clip (m1, m2, m3, h1, h2, h3) to 1080x1920 @ 30 fps (H.264/yuv420p/bt709/+faststart),
 * plus a 720p preview (<= 12 MB), a 12-frame 4x3 PNG contact sheet, and a probe JSON report.
 *
 * Usage:
 *   node --import tsx scripts/render-story.ts <slug> --shots-dir <raw-dir> --out-dir <out-dir> [--crf 18]
 */
import { spawnSync } from "node:child_process";
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { buildStoryAudio } from "../src/stories/audio.ts";
import { getStoryBySlug, STORY_FPS } from "../src/stories/catalog.ts";
import type { StoryShellProps, StorySlug } from "../src/stories/types.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

interface BundledTools {
  ffmpeg: string;
  ffprobe: string;
  libDir: string;
}

function resolveBundledTools(): BundledTools {
  const pnpmDir = join(REPO_ROOT, "node_modules/.pnpm");
  if (existsSync(pnpmDir)) {
    for (const entry of readdirSync(pnpmDir)) {
      if (!entry.startsWith("@remotion+compositor-")) continue;
      const pkg = entry.slice(0, entry.lastIndexOf("@")).replace("+", "/");
      const dir = join(pnpmDir, entry, "node_modules", pkg);
      const ffmpeg = join(dir, "ffmpeg");
      const ffprobe = join(dir, "ffprobe");
      if (existsSync(ffmpeg) && existsSync(ffprobe)) {
        return { ffmpeg, ffprobe, libDir: dir };
      }
    }
  }
  throw new Error("Could not locate Remotion bundled ffmpeg/ffprobe inside node_modules");
}

function toolEnv(tools: BundledTools): NodeJS.ProcessEnv {
  return {
    ...process.env,
    LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH
      ? `${tools.libDir}:${process.env.LD_LIBRARY_PATH}`
      : tools.libDir,
  };
}

function probeMedia(tools: BundledTools, filePath: string) {
  const res = spawnSync(
    tools.ffprobe,
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration,size:stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt,color_space,channels,sample_rate",
      "-of",
      "json",
      filePath,
    ],
    { encoding: "utf8", env: toolEnv(tools) },
  );
  if (res.status !== 0) {
    throw new Error(`ffprobe failed on ${filePath}: ${res.stderr}`);
  }
  const data = JSON.parse(res.stdout) as {
    format?: { duration?: string; size?: string };
    streams?: Array<Record<string, unknown>>;
  };
  const streams = data.streams ?? [];
  const v = streams.find((s) => s.codec_type === "video") ?? {};
  const a = streams.find((s) => s.codec_type === "audio");
  return {
    width: Number(v.width ?? 0),
    height: Number(v.height ?? 0),
    durationSec: Number(data.format?.duration ?? 0),
    codec: String(v.codec_name ?? "unknown"),
    pixFmt: String(v.pix_fmt ?? "unknown"),
    fps: String(v.r_frame_rate ?? "0/0"),
    colorSpace: String(v.color_space ?? "unknown"),
    audioCodec: a ? String(a.codec_name ?? null) : null,
    audioSampleRate: a ? Number(a.sample_rate ?? 0) : null,
    audioChannels: a ? Number(a.channels ?? 0) : null,
    sizeBytes: Number(data.format?.size ?? statSync(filePath).size),
  };
}

function inspectMp4Atoms(mp4Path: string): { atoms: string[]; moovBeforeMdat: boolean } {
  const fd = openSync(mp4Path, "r");
  const size = statSync(mp4Path).size;
  const header = Buffer.alloc(16);
  const atoms: string[] = [];
  let offset = 0;
  try {
    while (offset + 8 <= size) {
      const n = readSync(fd, header, 0, 16, offset);
      if (n < 8) break;
      const boxSize32 = header.readUInt32BE(0);
      const boxType = header.toString("ascii", 4, 8);
      atoms.push(boxType);
      let boxSize = boxSize32;
      if (boxSize32 === 1 && n >= 16) boxSize = Number(header.readBigUInt64BE(8));
      else if (boxSize32 === 0 || boxSize < 8) break;
      offset += boxSize;
    }
  } finally {
    closeSync(fd);
  }
  const moov = atoms.indexOf("moov");
  const mdat = atoms.indexOf("mdat");
  return { atoms, moovBeforeMdat: moov >= 0 && mdat >= 0 && moov < mdat };
}

function encodeRgb24Png(width: number, height: number, rgb: Uint8Array): Buffer {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Uint8Array): number => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Uint8Array): Buffer => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 4, "ascii");
    Buffer.from(data.buffer, data.byteOffset, data.byteLength).copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const stride = width * 3;
  const raw = Buffer.alloc(height * (1 + stride));
  for (let y = 0; y < height; y++) {
    const dst = y * (1 + stride);
    raw[dst] = 0;
    raw.set(rgb.subarray(y * stride, (y + 1) * stride), dst + 1);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 6 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function generateContactSheet(tools: BundledTools, mp4Path: string, outPngPath: string): void {
  const info = probeMedia(tools, mp4Path);
  const cols = 4;
  const rows = 3;
  const count = cols * rows;
  const tileW = 360;
  const tileH = 640;
  const gap = 12;
  const sheetW = cols * tileW + (cols + 1) * gap;
  const sheetH = rows * tileH + (rows + 1) * gap;
  const canvas = new Uint8Array(sheetW * sheetH * 3);
  for (let i = 0; i < sheetW * sheetH; i++) {
    canvas[i * 3] = 8;
    canvas[i * 3 + 1] = 13;
    canvas[i * 3 + 2] = 18;
  }

  const usable = Math.max(0.5, info.durationSec - 0.15);
  for (let idx = 0; idx < count; idx++) {
    const t = (idx + 0.5) * (usable / count);
    const res = spawnSync(
      tools.ffmpeg,
      [
        "-v",
        "error",
        "-ss",
        t.toFixed(3),
        "-i",
        mp4Path,
        "-frames:v",
        "1",
        "-vf",
        `scale=${tileW}:${tileH}`,
        "-f",
        "image2pipe",
        "-vcodec",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "pipe:1",
      ],
      { maxBuffer: tileW * tileH * 4, env: toolEnv(tools) },
    );
    if (res.status !== 0 || !res.stdout || res.stdout.length < tileW * tileH * 3) {
      throw new Error(`Contact sheet tile ${idx + 1} extraction failed at ${t.toFixed(2)}s`);
    }
    const tile = res.stdout as Buffer;
    const ox = gap + (idx % cols) * (tileW + gap);
    const oy = gap + Math.floor(idx / cols) * (tileH + gap);
    for (let y = 0; y < tileH; y++) {
      canvas.set(tile.subarray(y * tileW * 3, (y + 1) * tileW * 3), ((oy + y) * sheetW + ox) * 3);
    }
  }
  mkdirSync(dirname(outPngPath), { recursive: true });
  writeFileSync(outPngPath, encodeRgb24Png(sheetW, sheetH, canvas));
}

function generate720pPreview(tools: BundledTools, srcMp4: string, outMp4: string): number {
  mkdirSync(dirname(outMp4), { recursive: true });
  let crf = 23;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = spawnSync(
      tools.ffmpeg,
      [
        "-y",
        "-v",
        "error",
        "-i",
        srcMp4,
        "-vf",
        "scale=720:1280",
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        String(crf),
        "-pix_fmt",
        "yuv420p",
        "-colorspace",
        "bt709",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-movflags",
        "+faststart",
        outMp4,
      ],
      { stdio: "inherit", env: toolEnv(tools) },
    );
    if (res.status !== 0) throw new Error(`720p preview encode failed for ${outMp4}`);
    const bytes = statSync(outMp4).size;
    if (bytes <= 12 * 1024 * 1024 || attempt === 2) return bytes;
    crf += 4;
  }
  return statSync(outMp4).size;
}

function parseCli(argv: string[]) {
  let slug = "";
  let shotsDir = "";
  let outDir = "";
  let crf = 18;
  let concurrency = 1;
  let customAudio = "";
  let voiceoverDisclosure = false;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--shots-dir") shotsDir = argv[++i];
    else if (a === "--out-dir") outDir = argv[++i];
    else if (a === "--crf") crf = Number(argv[++i]);
    else if (a === "--concurrency") concurrency = Math.min(2, Math.max(1, Number(argv[++i])));
    else if (a === "--audio") customAudio = argv[++i];
    else if (a === "--voiceover-disclosure") voiceoverDisclosure = true;
    else if (!a.startsWith("-") && !slug) slug = a;
    else throw new Error(`Unknown CLI argument: ${a}`);
  }
  if (!slug || !shotsDir || !outDir) {
    throw new Error(
      "Usage: node --import tsx scripts/render-story.ts <m1|m2|m3|h1|h2|h3> --shots-dir <dir> --out-dir <dir>",
    );
  }
  return {
    slug: slug as StorySlug,
    shotsDir: resolve(process.cwd(), shotsDir),
    outDir: resolve(process.cwd(), outDir),
    crf,
    concurrency,
    customAudio: customAudio ? resolve(process.cwd(), customAudio) : "",
    voiceoverDisclosure,
  };
}

function main(): void {
  const cli = parseCli(process.argv.slice(2));
  const story = getStoryBySlug(cli.slug);
  const tools = resolveBundledTools();

  const mediaRel = `generated/stories/${story.slug}`;
  const stageDir = join(REPO_ROOT, "public", mediaRel);
  rmSync(stageDir, { recursive: true, force: true });
  mkdirSync(stageDir, { recursive: true });

  for (const shot of story.shots) {
    const src = join(cli.shotsDir, shot.file);
    if (!existsSync(src)) {
      throw new Error(`Missing shot clip: ${src}`);
    }
    copyFileSync(src, join(stageDir, shot.file));
  }

  let audioMetrics: { integratedLufs: number | null; truePeakDb: number | null };
  const audioRel = `${mediaRel}/audio.wav`;
  if (cli.customAudio) {
    copyFileSync(cli.customAudio, join(REPO_ROOT, "public", audioRel));
    audioMetrics = { integratedLufs: null, truePeakDb: null };
  } else {
    const audio = buildStoryAudio(story);
    writeFileSync(join(REPO_ROOT, "public", audioRel), audio.wav);
    audioMetrics = {
      integratedLufs: Number(audio.integratedLufs.toFixed(2)),
      truePeakDb: Number(audio.truePeakDb.toFixed(2)),
    };
  }

  const props: StoryShellProps = {
    slug: story.slug,
    mediaBase: mediaRel,
    audioFile: audioRel,
    voiceoverDisclosure: cli.voiceoverDisclosure,
  };
  const propsPath = join(stageDir, "props.json");
  writeFileSync(propsPath, JSON.stringify(props, null, 2));

  mkdirSync(cli.outDir, { recursive: true });
  const stem = `${story.slug}-${story.id}`;
  const outMp4 = join(cli.outDir, `${story.slug}-1080x1920.mp4`);
  const previewMp4 = join(cli.outDir, `${story.slug}-720p.mp4`);
  const sheetPng = join(cli.outDir, `${story.slug}-sheet.png`);
  const probeJson = join(cli.outDir, `${story.slug}-probe.json`);

  console.log(
    `[render] ${story.id} (${story.durationSec.toFixed(2)}s @ ${STORY_FPS}fps, ` +
      `audio=${audioMetrics.integratedLufs ?? "custom"} LUFS / ${audioMetrics.truePeakDb ?? "custom"} dBTP) -> ${outMp4}`,
  );

  const require = createRequire(import.meta.url);
  const remotionCli = join(dirname(require.resolve("@remotion/cli/package.json")), "remotion-cli.js");
  const renderRun = spawnSync(
    process.execPath,
    [
      remotionCli,
      "render",
      "src/index.ts",
      story.id,
      outMp4,
      `--props=${propsPath}`,
      "--codec=h264",
      "--pixel-format=yuv420p",
      `--crf=${cli.crf}`,
      `--concurrency=${cli.concurrency}`,
      "--audio-codec=aac",
      "--audio-bitrate=192k",
    ],
    { cwd: REPO_ROOT, stdio: "inherit", env: process.env },
  );
  if (renderRun.error) throw renderRun.error;
  if (renderRun.status !== 0) process.exit(renderRun.status ?? 1);

  const probed = probeMedia(tools, outMp4);
  const atoms = inspectMp4Atoms(outMp4);
  const sizeMb = probed.sizeBytes / (1024 * 1024);
  console.log(
    `[verify] ${stem}: ${probed.width}x${probed.height} ${probed.fps}fps ${probed.codec}/${probed.pixFmt}/${probed.colorSpace} ` +
      `audio=${probed.audioCodec} ${probed.audioChannels}ch ${probed.audioSampleRate}Hz dur=${probed.durationSec.toFixed(2)}s ` +
      `size=${sizeMb.toFixed(2)}MB moovFirst=${atoms.moovBeforeMdat}`,
  );

  if (probed.sizeBytes > 30 * 1024 * 1024) {
    throw new Error(`MP4 exceeds 30 MB limit (${sizeMb.toFixed(2)} MB)`);
  }
  if (!atoms.moovBeforeMdat) {
    throw new Error(`MP4 does not have moov before mdat (${atoms.atoms.join(",")})`);
  }

  generateContactSheet(tools, outMp4, sheetPng);
  const previewBytes = generate720pPreview(tools, outMp4, previewMp4);
  console.log(`[outputs] sheet=${sheetPng} preview=${previewMp4} (${(previewBytes / (1024 * 1024)).toFixed(2)}MB)`);

  writeFileSync(
    probeJson,
    JSON.stringify(
      {
        id: story.id,
        slug: story.slug,
        kind: story.kind,
        title: story.title,
        output: outMp4,
        previewMp4,
        previewBytes,
        sheetPng,
        probed,
        atoms,
        audio: audioMetrics,
      },
      null,
      2,
    ) + "\n",
  );
}

main();
