/**
 * pnpm ring-escape:render --music <file or folder> [--preset <name>] [--licence <file>] [options]
 *
 * Builds the ring escape (version 3) from any local recording, in one go:
 *  1. decodes the recording and analyses it: the cue sheet (quiet passages, build, climax, the attack of the
 *     final chord, the end of the last chord, the excerpt, beats and strong onsets), as JSON and text;
 *  2. searches seeds (real physics, nothing scripted) for one continuous take whose longest run of escapes
 *     comes last and lands its final escape on the final chord (within one frame), preferring escapes on
 *     beats and in the loud, fast passages;
 *  3. mixes the soundtrack (about 20 % inside the rings, full on every escape, back over about 0.6 s);
 *  4. renders the picture (Remotion, muted), muxes the soundtrack with ffmpeg and checks A/V sync by cross-
 *     correlation, then writes the master, the upload copy (under 40 MB), a preview, a contact sheet, a cover,
 *     the credit line and timing.txt. A take that misses the ending rule or the sync check fails loudly.
 *
 * The licence gate: a preset whose recording is not pinned as public domain needs --licence <file> for the
 * full set; without it only a private preview (`<name>-private-preview.mp4`) goes to --private-dir.
 * Options: --out <dir> --private-dir <dir> --seed <n> --seeds <max> --want <n> --workers <n>
 *   --concurrency <n> --preview-width <px> --preview-max-mb <MB> --until <time> --stand-in <label>
 *   --no-render --keep-work
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cueSheetText, detectCues, formatTime, type CueSheet } from "../src/ring-escape-3/cues.ts";
import { findLook, type Look } from "../src/ring-escape-3/looks.ts";
import { envelopeTiming, loudnessOf, mixSoundtrack, pentaBase, SR, type MixResult } from "../src/ring-escape-3/mix.ts";
import { monoOf, readWav, slicePcm, type Pcm } from "../src/ring-escape-3/pcm.ts";
import { decodePng, encodePng } from "../src/ring-escape-3/png.ts";
import { findPreset, licenceGate, presetForFile, presetProblems, tuningOf, type Preset } from "../src/ring-escape-3/presets.ts";
import { END_CARD_SECONDS, RING_FPS, type RingEscape3Props } from "../src/ring-escape-3/RingEscape3Shell.tsx";
import {
  DEFAULT_RULES,
  escapeMoments,
  fieldForCues,
  fieldForLook,
  nearestGap,
  scoreTake,
  V3_FIELD,
  type SearchRules,
  type TakeCues,
  type TakeScore,
} from "../src/ring-escape-3/search.ts";
import { runsOf, simulateField, traceToJson, type FieldParams, type RingTrace } from "../src/ring-escape-3/sim.ts";
import { describeFound, searchSeeds } from "./ring-escape-3-search.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const AUDIO_EXT = new Set([".mp3", ".m4a", ".aac", ".wav", ".flac", ".ogg", ".oga", ".opus", ".mp4", ".webm"]);
export const UPLOAD_MAX_MB = 40;

export class Fail extends Error {}

// ---------------------------------------------------------------------------------------------------
// arguments

export type Args = {
  music: string;
  preset: string | null;
  licence: string | null;
  out: string;
  privateDir: string;
  seed: number | null;
  seeds: number;
  want: number;
  workers: number;
  concurrency: number;
  previewWidth: number;
  previewMaxMb: number | null;
  until: number | null;
  standIn: string | null;
  render: boolean;
  keepWork: boolean;
};

/** "2:46.6" or "166.6" -> seconds. */
export function parseTime(v: string): number {
  const m = /^(\d+):(\d+(?:\.\d+)?)$/.exec(v.trim());
  const t = m ? Number(m[1]) * 60 + Number(m[2]) : Number(v);
  if (!Number.isFinite(t) || t <= 0) throw new Fail(`not a time: ${v}`);
  return t;
}

export function parseArgs(argv: readonly string[]): Args {
  const opts = new Map<string, string | true>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) throw new Fail(`unexpected argument ${a}`);
    const eq = a.indexOf("=");
    if (eq > 0) opts.set(a.slice(2, eq), a.slice(eq + 1));
    else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) opts.set(a.slice(2), argv[++i]);
    else opts.set(a.slice(2), true);
  }
  const str = (k: string): string | null => {
    const v = opts.get(k);
    if (v === undefined) return null;
    if (v === true) throw new Fail(`--${k} needs a value`);
    return v;
  };
  const num = (k: string, d: number): number => {
    const v = str(k);
    if (v === null) return d;
    const n = Number(v);
    if (!Number.isFinite(n)) throw new Fail(`--${k}: not a number: ${v}`);
    return n;
  };
  const known = new Set(["music", "preset", "licence", "license", "out", "private-dir", "seed", "seeds", "want", "workers", "concurrency", "preview-width", "preview-max-mb", "until", "stand-in", "no-render", "keep-work"]);
  for (const k of opts.keys()) if (!known.has(k)) throw new Fail(`unknown option --${k}`);
  const music = str("music");
  if (!music) throw new Fail("--music <file or folder> is required");
  const seed = str("seed");
  const until = str("until");
  return {
    music: resolve(music),
    preset: str("preset"),
    licence: str("licence") ?? str("license"),
    out: resolve(str("out") ?? join(root, "out", "ring-escape-3")),
    privateDir: resolve(str("private-dir") ?? join(root, "out", "ring-escape-3-private")),
    seed: seed === null ? null : Number(seed),
    seeds: num("seeds", 1_500_000),
    want: num("want", 12),
    workers: num("workers", Math.max(1, Math.min(8, availableParallelism() - 2))),
    concurrency: num("concurrency", 3),
    previewWidth: num("preview-width", 720),
    previewMaxMb: str("preview-max-mb") === null ? null : num("preview-max-mb", 0),
    until: until === null ? null : parseTime(until),
    standIn: str("stand-in"),
    render: !opts.has("no-render"),
    keepWork: opts.has("keep-work"),
  };
}

/** A file, or the single audio file inside a folder. */
export function resolveMusic(path: string): string {
  if (!existsSync(path)) throw new Fail(`no such file or folder: ${path}`);
  if (statSync(path).isFile()) return path;
  const files = readdirSync(path).filter((f) => AUDIO_EXT.has(extname(f).toLowerCase()));
  if (files.length !== 1) throw new Fail(`${path} must hold exactly one audio file (${AUDIO_EXT.size} kinds); found ${files.length}: ${files.join(", ") || "none"}`);
  return join(path, files[0]);
}

// ---------------------------------------------------------------------------------------------------
// tools

export function ffmpeg(args: readonly string[], opts: { capture?: boolean } = {}): string {
  const bin = process.env.FFMPEG;
  const r = bin
    ? spawnSync(bin, ["-hide_banner", ...args], { encoding: "utf8", maxBuffer: 1 << 26 })
    : spawnSync(join(root, "node_modules/.bin/remotion"), ["ffmpeg", "-hide_banner", ...args], { encoding: "utf8", maxBuffer: 1 << 26 });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Fail(`ffmpeg failed (${r.status}): ${(r.stderr || "").slice(-1500)}`);
  return opts.capture ? `${r.stdout}\n${r.stderr}` : "";
}

const sha = (algo: string, path: string) => createHash(algo).update(readFileSync(path)).digest("hex");
const mb = (path: string) => statSync(path).size / 1e6;
const log = (s: string) => console.log(`[ring-escape] ${s}`);

export function decode(music: string, wav: string): Pcm {
  ffmpeg(["-v", "error", "-y", "-i", music, "-vn", "-ac", "2", "-ar", String(SR), "-c:a", "pcm_s24le", wav]);
  return readWav(new Uint8Array(readFileSync(wav)));
}

// ---------------------------------------------------------------------------------------------------
// cues in scene time

export function takeCuesOf(c: CueSheet): TakeCues {
  const S = c.excerpt.start;
  const sceneSec = c.excerpt.seconds;
  const inScene = (t: number) => t >= 0 && t <= sceneSec;
  const targets = [...new Set([...c.beats, ...c.strongOnsets].map((t) => Math.round((t - S) * 1e4) / 1e4))].filter(inScene).sort((a, b) => a - b);
  return {
    sceneSec,
    buildStart: c.build.start - S,
    buildPeak: c.build.peak - S,
    resolution: c.resolution.t - S,
    targets,
    lively: c.lively.map((s) => ({ start: s.start - S, end: s.end - S })),
  };
}

// ---------------------------------------------------------------------------------------------------
// A/V sync: best lag between the produced file's audio and the mix, at several probes

/**
 * The lag (samples; positive = `a` is late) at which `a` best matches `ref` over [at, at + len), by
 * normalised cross-correlation, so a louder stretch of a decaying note cannot win over the true alignment.
 */
export function bestLag(a: Pcm, ref: { left: Float32Array; right: Float32Array }, at: number, len: number, maxLag: number): { lag: number; corr: number } {
  const s = Math.round(at * SR);
  const m = Math.round(len * SR);
  let best = -Infinity;
  let bestLag = 0;
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    let ab = 0;
    let aa = 0;
    let bb = 0;
    for (let i = s; i < s + m; i += 2) {
      const j = i + lag;
      if (j < 0 || j >= a.left.length || i >= ref.left.length) continue;
      ab += a.left[j] * ref.left[i] + a.right[j] * ref.right[i];
      aa += a.left[j] * a.left[j] + a.right[j] * a.right[j];
      bb += ref.left[i] * ref.left[i] + ref.right[i] * ref.right[i];
    }
    const c = aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
    if (c > best) {
      best = c;
      bestLag = lag;
    }
  }
  return { lag: bestLag, corr: Math.max(0, best) };
}

export function syncCheck(file: string, work: string, mix: MixResult, probes: number[]): { lags: number[]; corr: number[]; ok: boolean; text: string } {
  const wav = join(work, `${basename(file)}.check.wav`);
  ffmpeg(["-v", "error", "-y", "-i", file, "-vn", "-ac", "2", "-ar", String(SR), "-c:a", "pcm_s16le", wav]);
  const got = readWav(new Uint8Array(readFileSync(wav)));
  rmSync(wav, { force: true });
  const lags: number[] = [];
  const corr: number[] = [];
  for (const t of probes) {
    const r = bestLag(got, mix, t, 0.8, 4800);
    lags.push(r.lag);
    corr.push(r.corr);
  }
  const ok = lags.length > 0 && lags.every((l) => Math.abs(l) <= 24) && corr.every((c) => c > 0.9);
  const text = `${basename(file)}: lag ${lags.map((l) => `${l}`).join(", ")} samples at ${probes.map((t) => t.toFixed(1)).join(", ")} s (${(
    (Math.max(...lags.map(Math.abs)) / SR) *
    1000
  ).toFixed(2)} ms at most), correlation ${Math.min(...corr).toFixed(3)} or better: ${ok ? "PASS" : "FAIL"}`;
  return { lags, corr, ok, text };
}

// ---------------------------------------------------------------------------------------------------
// contact sheet: frames pulled as raw RGB, laid out 6 x 2 with a tiny bitmap font for the times

const GLYPHS: Record<string, string[]> = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  s: ["00000", "00000", "01111", "10000", "01110", "00001", "11110"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

function drawLabel(buf: Buffer, w: number, x0: number, y0: number, label: string, scale = 3): void {
  const cw = 6 * scale;
  const boxW = label.length * cw + 2 * scale;
  const boxH = 9 * scale;
  for (let y = y0; y < y0 + boxH; y++) for (let x = x0; x < x0 + boxW; x++) buf.fill(0, (y * w + x) * 3, (y * w + x) * 3 + 3);
  [...label].forEach((ch, i) => {
    const g = GLYPHS[ch] ?? GLYPHS[" "];
    for (let gy = 0; gy < 7; gy++)
      for (let gx = 0; gx < 5; gx++) {
        if (g[gy][gx] !== "1") continue;
        for (let dy = 0; dy < scale; dy++)
          for (let dx = 0; dx < scale; dx++) {
            const x = x0 + scale + i * cw + gx * scale + dx;
            const y = y0 + scale + gy * scale + dy;
            const o = (y * w + x) * 3;
            buf[o] = 200;
            buf[o + 1] = 255;
            buf[o + 2] = 0;
          }
      }
  });
}

export function contactSheet(video: string, times: number[], out: string, work: string): void {
  const tw = 360;
  const th = 640;
  const cols = 6;
  const rows = 2;
  const gut = 6;
  const W = cols * tw + (cols + 1) * gut;
  const H = rows * th + (rows + 1) * gut;
  const sheet = Buffer.alloc(W * H * 3, 24);
  times.slice(0, cols * rows).forEach((t, k) => {
    // the bundled ffmpeg has no raw-video output and no tiling filter: frames come out as PNG
    const png = join(work, `sheet-${k}.png`);
    ffmpeg(["-v", "error", "-y", "-ss", t.toFixed(3), "-i", video, "-frames:v", "1", "-vf", `scale=${tw}:${th}:flags=lanczos`, "-pix_fmt", "rgb24", "-c:v", "png", png]);
    const img = decodePng(readFileSync(png));
    rmSync(png, { force: true });
    if (img.width !== tw || img.height !== th) throw new Fail(`contact sheet frame is ${img.width}x${img.height}, not ${tw}x${th}`);
    const x0 = gut + (k % cols) * (tw + gut);
    const y0 = gut + Math.floor(k / cols) * (th + gut);
    for (let y = 0; y < th; y++) img.data.copy(sheet, ((y0 + y) * W + x0) * 3, y * tw * 3, (y + 1) * tw * 3);
    drawLabel(sheet, W, x0 + 8, y0 + th - 8 - 27, `${t.toFixed(2)} s`);
  });
  const png = join(work, "sheet.png");
  writeFileSync(png, encodePng({ width: W, height: H, data: sheet }));
  ffmpeg(["-v", "error", "-y", "-i", png, "-frames:v", "1", "-q:v", "3", out]);
  rmSync(png, { force: true });
}

// ---------------------------------------------------------------------------------------------------
// encodes

const BT709 = ["-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"];

/** Two-pass x264 to a target size (MB), audio from the mix WAV. */
export function encodeToSize(src: string, mixWav: string, out: string, work: string, seconds: number, maxMb: number, audioKbps: number, scale: string | null): void {
  const videoKbps = Math.max(300, Math.min(10000, Math.floor(((maxMb * 0.94 * 8e6) / seconds - audioKbps * 1000) / 1000)));
  const vf = scale ? ["-vf", scale] : [];
  const pass = join(work, `x264-${basename(out)}`);
  const v = ["-c:v", "libx264", "-preset", "slow", "-b:v", `${videoKbps}k`, "-maxrate", `${Math.round(videoKbps * 1.5)}k`, "-bufsize", `${videoKbps * 3}k`, ...BT709, "-passlogfile", pass];
  ffmpeg(["-v", "error", "-y", "-i", src, ...vf, "-an", ...v, "-pass", "1", "-f", "null", "-"]);
  ffmpeg(["-v", "error", "-y", "-i", src, "-i", mixWav, "-map", "0:v:0", "-map", "1:a:0", ...vf, ...v, "-pass", "2", "-c:a", "aac", "-b:a", `${audioKbps}k`, "-shortest", "-movflags", "+faststart", out]);
  for (const f of readdirSync(work)) if (f.startsWith(basename(pass))) rmSync(join(work, f), { force: true });
}

export function encodeCrf(src: string, mixWav: string, out: string, scale: string, crf: number, audioKbps: number): void {
  ffmpeg(["-v", "error", "-y", "-i", src, "-i", mixWav, "-map", "0:v:0", "-map", "1:a:0", "-vf", scale, "-c:v", "libx264", "-preset", "medium", "-crf", String(crf), ...BT709, "-c:a", "aac", "-b:a", `${audioKbps}k`, "-shortest", "-movflags", "+faststart", out]);
}

export function loudnessOfFile(file: string): { i: number; tp: number; lra: number } {
  const txt = ffmpeg(["-nostats", "-i", file, "-vn", "-af", "loudnorm=print_format=json", "-f", "null", "-"], { capture: true });
  const get = (k: string) => Number(new RegExp(`"${k}"\\s*:\\s*"(-?[\\d.]+|-?inf)"`).exec(txt)?.[1] ?? NaN);
  return { i: get("input_i"), tp: get("input_tp"), lra: get("input_lra") };
}

// ---------------------------------------------------------------------------------------------------
// the timing report

export function timingReport(o: {
  preset: Preset;
  cues: CueSheet;
  take: TakeCues;
  trace: RingTrace;
  s: TakeScore;
  rules: SearchRules;
  mix: MixResult;
  env: { quietGain: number; easeSeconds: number; attackSeconds: number };
  sync: string[];
  loud: { i: number; tp: number; lra: number } | null;
}): { text: string; endingOk: boolean } {
  const { cues, take, trace, s, rules, mix } = o;
  const fps = RING_FPS;
  const sceneEsc = trace.escapes.filter((e) => e.t <= take.sceneSec);
  const moments = escapeMoments(sceneEsc);
  const tol = rules.beatFrames / fps;
  const errMs = s.hitError * 1000;
  const endingOk = Math.abs(s.hitError) <= rules.hitFrames / fps + 1e-9 && s.ok;
  const runs = runsOf(sceneEsc, rules.runGap);
  const section = (a: number, b: number): string => {
    const names: string[] = [];
    if (b >= take.buildStart && a <= take.buildPeak) names.push("build");
    if (b > take.buildPeak && a < take.resolution) names.push("approach to the final chord");
    if (Math.abs(b - take.resolution) <= 1 / fps) names.push("lands on the final chord");
    if ((take.lively ?? []).some((l) => b >= l.start && a <= l.end)) names.push("loud and fast passage");
    const S = cues.excerpt.start;
    if (cues.quietPassages.some((q) => b >= q.start - S && a <= q.end - S)) names.push("quiet passage");
    return names.length ? names.join(", ") : "elsewhere";
  };
  const et = envelopeTiming(mix.gain, sceneEsc.map((e) => e.t), o.env);
  const lines = [
    `Timing report: ${o.preset.title}${o.preset.composer ? `, ${o.preset.composer}` : ""} (preset ${o.preset.name}), seed ${trace.seed}`,
    "",
    `Ending rule (final escape on the attack of the final chord, within ${rules.hitFrames} frame = ${((rules.hitFrames / fps) * 1000).toFixed(1)} ms): ${endingOk ? "PASS" : "FAIL"}`,
    `  final escape ${s.final.end.toFixed(4)} s, final chord ${take.resolution.toFixed(4)} s (${formatTime(cues.resolution.t)} in the track): ${errMs >= 0 ? "+" : ""}${errMs.toFixed(1)} ms`,
    `  the longest run leads into it: ${s.final.count.toLocaleString("en-US")} rings from ${s.final.start.toFixed(2)} to ${s.final.end.toFixed(2)} s (${(s.final.end - s.final.start).toFixed(2)} s, longest pause ${s.finalMaxGap.toFixed(2)} s); every earlier run is shorter and smaller`,
    `  then the picture holds ${(take.sceneSec - take.resolution).toFixed(2)} s while the last chord rings (to ${take.sceneSec.toFixed(2)} s, where it falls under ${cues.endThresholdDb} dBFS): ${
      s.emptied ? "no ring is left, so nothing more can escape" : `no escape after it, ${s.ringsLeft.toLocaleString("en-US")} rings to go`
    }`,
    "",
    `Beats: ${cues.beats.length} beats (about ${cues.bpm.toFixed(0)} per minute) and ${cues.strongOnsets.length} strong onsets in the excerpt`,
    `  escape moments (first escape of each burst) on a beat or strong onset, within ${rules.beatFrames} frames: ${s.beatHits} of ${s.moments} (${s.moments ? ((100 * s.beatHits) / s.moments).toFixed(0) : 0} %)`,
    `  all escapes within ${rules.beatFrames} frames of one: ${sceneEsc.filter((e) => nearestGap(take.targets ?? [], e.t) <= tol).length} of ${sceneEsc.length}`,
    `  bounces on a beat or strong onset: ${s.bounceBeatHits} of ${s.bounces} (${s.bounces ? ((100 * s.bounceBeatHits) / s.bounces).toFixed(0) : 0} %)`,
    `  escape moments in loud, fast passages: ${s.livelyMoments} of ${s.moments}`,
    "",
    "Run windows against the music sections (escapes no more than " + rules.runGap.toFixed(1) + " s apart):",
    ...runs.map((r) => `  ${r.start.toFixed(2)}-${r.end.toFixed(2)} s: ${r.count.toLocaleString("en-US")} ring${r.count === 1 ? "" : "s"} (${section(r.start, r.end)})`),
    `  music sections: build ${take.buildStart.toFixed(2)}-${take.buildPeak.toFixed(2)} s; final chord ${take.resolution.toFixed(2)} s; loud and fast ${
      (take.lively ?? []).map((l) => `${Math.max(0, l.start).toFixed(1)}-${l.end.toFixed(1)}`).join(", ") || "none"
    }`,
    "",
    `Envelope (measured on the gain applied to the music): full within ${et.riseMs.toFixed(1)} ms of every escape; back to ${(o.env.quietGain * 100).toFixed(0)} % ${et.easeMs.toFixed(0)} ms after an isolated escape`,
    `  inside the rings the mix measures ${mix.quietLufs.toFixed(1)} LUFS where the same stretches of music at full would measure ${mix.musicQuietLufs.toFixed(1)} LUFS: ${(mix.musicQuietLufs - mix.quietLufs).toFixed(1)} LU quieter (K-weighted, taps included)`,
    `  at full (escapes) the mix measures ${mix.fullLufs.toFixed(1)} LUFS (the music alone there ${mix.musicFullLufs.toFixed(1)} LUFS); quiet stretches against full stretches: ${(mix.fullLufs - mix.quietLufs).toFixed(1)} LU`,
    o.loud ? `  master: ${o.loud.i.toFixed(1)} LUFS integrated, true peak ${o.loud.tp.toFixed(1)} dBTP, loudness range ${o.loud.lra.toFixed(1)} LU` : "  master: not rendered",
    "",
    "A/V sync (the picture is rendered muted and the mix is muxed by ffmpeg, so Remotion's 2,048-sample AAC delay does not arise; measured by cross-correlating each file's audio with the mix):",
    ...(o.sync.length ? o.sync.map((x) => `  ${x}`) : ["  not rendered"]),
  ];
  return { text: lines.join("\n") + "\n", endingOk };
}

// ---------------------------------------------------------------------------------------------------

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const music = resolveMusic(args.music);
  const preset = args.preset ? findPreset(args.preset) : presetForFile(basename(music));
  const problems = presetProblems(preset);
  if (problems.length) throw new Fail(`preset problems: ${problems.join("; ")}`);
  const look: Look = findLook(preset.look);
  const tuning = tuningOf(preset);
  if (args.licence && (!existsSync(args.licence) || statSync(args.licence).size === 0)) throw new Fail(`--licence ${args.licence}: missing or empty`);
  const musicSha1 = sha("sha1", music);
  const gate = licenceGate(preset, musicSha1, args.licence ? resolve(args.licence) : null);
  const name = preset.outputName + (args.standIn ? "-STAND-IN" : "");
  const outDir = gate.full ? args.out : args.privateDir;
  const work = join(root, "out", "ring-escape-3-work", name);
  const gen = join(root, "public", "generated", "ring-escape-3", name);
  for (const d of [outDir, work, gen]) mkdirSync(d, { recursive: true });
  log(`music ${basename(music)} (SHA-1 ${musicSha1}); preset ${preset.name}; look ${look.name}; ${gate.reason}`);
  log(`outputs -> ${outDir}`);
  if (args.standIn) writeFileSync(join(outDir, "README-STAND-IN.txt"), `Files named ${name}-* in this folder were made from STAND-IN audio (${basename(music)}) to test the ${preset.name} preset end to end.\nThey are not a ${preset.title} video. Label shown in the picture: "${args.standIn}".\n`);

  // 1. decode and analyse
  let pcm = decode(music, join(work, "decoded.wav"));
  if (args.until !== null) pcm = slicePcm(pcm, 0, Math.min(args.until, pcm.left.length / SR));
  const { cues } = detectCues(monoOf(pcm), SR, tuning);
  const header = [
    `Cue sheet: ${preset.title}${preset.composer ? `, ${preset.composer}` : ""}${preset.performer ? `, ${preset.performer}` : ""} (preset ${preset.name})`,
    `File ${basename(music)}, SHA-1 ${musicSha1}${args.until !== null ? `, used up to ${formatTime(args.until)} (--until)` : ""}`,
    `Licence gate: ${gate.reason}`,
  ];
  writeFileSync(join(outDir, `${name}-cues.txt`), cueSheetText(cues, header));
  writeFileSync(join(outDir, `${name}-cues.json`), JSON.stringify({ preset: preset.name, file: basename(music), sha1: musicSha1, until: args.until, gate, cues }, null, 1));
  log(`cues: excerpt ${formatTime(cues.excerpt.start)}-${formatTime(cues.excerpt.end)} (${cues.excerpt.seconds.toFixed(2)} s), final chord ${formatTime(cues.resolution.t)}, key ${cues.key.name}`);

  // 2. the take
  const take = takeCuesOf(cues);
  const field: FieldParams = fieldForCues(fieldForLook(V3_FIELD, look), take);
  const rules: SearchRules = { ...DEFAULT_RULES };
  const sceneFrames = Math.ceil(take.sceneSec * RING_FPS);
  let seed = args.seed;
  if (seed === null) {
    const found: { seed: number; s: TakeScore }[] = [];
    let from = 1;
    const round = 100_000;
    while (found.length < args.want && from <= args.seeds) {
      const count = Math.min(round, args.seeds - from + 1);
      const r = await searchSeeds({ field, cues: take, rules, from, count, workers: args.workers });
      found.push(...r.found);
      log(`searched seeds ${from}-${from + count - 1} in ${r.seconds.toFixed(0)} s: ${r.found.length} pass (${found.length} so far)`);
      from += count;
    }
    if (!found.length) throw new Fail(`no seed among ${from - 1} passes every rule (the ending rule above all); search more seeds with --seeds, or say so`);
    found.sort((a, b) => b.s.score - a.s.score || a.seed - b.seed);
    writeFileSync(join(work, "candidates.txt"), found.map(describeFound).join("\n") + "\n");
    seed = found[0].seed;
    log(`best of ${found.length}: ${describeFound(found[0])}`);
  }
  const trace = simulateField(field, seed, sceneFrames);
  const s = scoreTake(trace, take, rules);
  if (!s.ok) throw new Fail(`seed ${seed} breaks the rules: ${s.why.join("; ")}`);
  writeFileSync(join(gen, "trace.json"), traceToJson(trace));

  // 3. the soundtrack
  const totalSec = take.sceneSec + END_CARD_SECONDS;
  const totalFrames = sceneFrames + END_CARD_SECONDS * RING_FPS;
  const env = { quietGain: tuning.quietGain, easeSeconds: tuning.easeSeconds, attackSeconds: 0.012 };
  const excerpt = slicePcm(pcm, cues.excerpt.start, cues.excerpt.end);
  const mix = mixSoundtrack(trace, excerpt, take.sceneSec, totalFrames / RING_FPS, env, pentaBase(cues.key.tonic, cues.key.mode));
  const mixWav = join(gen, "mix.wav");
  writeFileSync(mixWav, mix.wav);
  log(`mix: peak ${mix.peakDb.toFixed(2)} dBFS, ${mix.loudness.toFixed(1)} LUFS; inside the rings ${mix.quietLufs.toFixed(1)} LUFS, at full ${mix.fullLufs.toFixed(1)} LUFS`);
  if (preset.credit) writeFileSync(join(outDir, `${name}-credit.txt`), preset.credit.split(" / ").join("\n") + "\n");

  const props: RingEscape3Props = { slug: name, look: look.name, sceneFrames, totalFrames, credit: preset.credit, standIn: args.standIn };
  const sync: string[] = [];
  let loud: { i: number; tp: number; lra: number } | null = null;
  let syncOk = true;
  const probes = escapeMoments(trace.escapes.filter((e) => e.t <= take.sceneSec - 1))
    .filter((t, i, a) => i === 0 || t - a[i - 1] > 2)
    .slice(0, 5)
    .concat([take.resolution - 0.4]);
  if (args.render) {
    // 4. picture (muted), then the mix muxed by ffmpeg
    const propsFile = join(work, "props.json");
    writeFileSync(propsFile, JSON.stringify(props));
    const video = join(work, "video.mp4");
    const cli = join(root, "node_modules/.bin/remotion");
    const t0 = Date.now();
    const r = spawnSync(
      cli,
      ["render", "src/index.ts", "RingEscape3", video, `--props=${propsFile}`, "--muted", "--codec=h264", "--crf=18", `--concurrency=${args.concurrency}`, "--log=error"],
      { cwd: root, stdio: "inherit", env: process.env },
    );
    if (r.status !== 0) throw new Fail(`remotion render exited with ${r.status}`);
    log(`rendered ${totalFrames} frames in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    const master = join(gate.full ? outDir : work, `${name}.mp4`);
    ffmpeg(["-v", "error", "-y", "-i", video, "-i", mixWav, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-shortest", "-movflags", "+faststart", master]);
    rmSync(video, { force: true });
    const check = (file: string) => {
      const c = syncCheck(file, work, mix, probes);
      sync.push(c.text);
      syncOk &&= c.ok;
    };
    check(master);
    loud = loudnessOfFile(master);
    const pw = Math.round(args.previewWidth / 2) * 2;
    const ph = Math.round((pw * 16) / 9 / 2) * 2;
    const scale = `scale=${pw}:${ph}:flags=lanczos`;
    const previewOf = (out: string) =>
      args.previewMaxMb ? encodeToSize(master, mixWav, out, work, totalSec, args.previewMaxMb, 96, scale) : encodeCrf(master, mixWav, out, scale, 22, 160);
    const sheetTimes = sheetMoments(trace, take, s, totalSec);
    if (gate.full) {
      const upload = join(outDir, `${name}-upload.mp4`);
      encodeToSize(master, mixWav, upload, work, totalSec, UPLOAD_MAX_MB - 2, 192, null);
      check(upload);
      const preview = join(outDir, `${name}-${pw}p.mp4`);
      previewOf(preview);
      check(preview);
      contactSheet(master, sheetTimes, join(outDir, `${name}-sheet.jpg`), work);
      ffmpeg(["-v", "error", "-y", "-ss", Math.max(0, take.resolution - 0.6).toFixed(3), "-i", master, "-frames:v", "1", "-q:v", "2", join(outDir, `${name}-cover.jpg`)]);
      if (preset.licence.kind === "public-domain") copyFileSync(join(root, preset.licence.file), join(outDir, `${name}-licence.md`));
      log(`master ${mb(master).toFixed(1)} MB, upload ${mb(upload).toFixed(1)} MB, preview ${mb(preview).toFixed(1)} MB`);
      if (mb(upload) >= UPLOAD_MAX_MB) throw new Fail(`upload copy is ${mb(upload).toFixed(1)} MB, not under ${UPLOAD_MAX_MB} MB`);
    } else {
      const preview = join(outDir, `${name}-private-preview.mp4`);
      encodeCrf(master, mixWav, preview, "scale=720:1280:flags=lanczos", 22, 160);
      check(preview);
      contactSheet(master, sheetTimes, join(outDir, `${name}-sheet.jpg`), work);
      rmSync(master, { force: true });
      log(`private preview ${mb(preview).toFixed(1)} MB (no master, no upload copy: ${gate.reason})`);
    }
  }
  const rep = timingReport({ preset, cues, take, trace, s, rules, mix, env, sync, loud });
  writeFileSync(join(outDir, `${name}-timing.txt`), rep.text);
  console.log(rep.text);
  if (!args.keepWork) rmSync(work, { recursive: true, force: true });
  if (!rep.endingOk) throw new Fail("the take misses the ending rule");
  if (!syncOk) throw new Fail("the A/V sync check failed");
  log("done");
}

/** Twelve moments for the contact sheet: the start, early action, the build, the final run, the hold, the end card. */
export function sheetMoments(trace: RingTrace, take: TakeCues, s: TakeScore, totalSec: number): number[] {
  const first = trace.escapes.length ? trace.escapes[0].t : 1;
  const near = trace.bounces.find((b) => b.missPx <= 12 && b.t > 1)?.t ?? take.sceneSec * 0.2;
  const R = take.resolution;
  const f = s.final;
  const pts = [
    0.2,
    Math.min(first + 0.1, take.sceneSec * 0.15),
    near + 0.15,
    take.sceneSec * 0.33,
    take.buildStart,
    (take.buildStart + f.start) / 2,
    f.start + 0.1,
    (f.start + R) / 2,
    R - 0.1,
    R + 0.3,
    take.sceneSec - 0.3,
    totalSec - 1.2,
  ];
  return pts.map((t) => Math.max(0, Math.min(totalSec - 0.05, t))).sort((a, b) => a - b);
}

const isMain = Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((e) => {
    if (e instanceof Fail) {
      console.error(`[ring-escape] FAILED: ${e.message}`);
      process.exit(2);
    }
    console.error(e);
    process.exit(1);
  });
}

export { loudnessOf };
