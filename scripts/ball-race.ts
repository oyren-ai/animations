/**
 * Ball race: one command from the physics to the finished clip.
 *
 *   pnpm ball-race search [--from 1] [--count 3000] [--want 10]
 *       simulates seeds in order and lists those that pass every race rule (src/ball-race/race.ts)
 *   pnpm ball-race render --music <dir>[,<dir>...] --out <dir> [--seed n|search] [--stills 0,60,900] [--no-render]
 *       [--concurrency 2] [--reuse-picture]
 *       1. simulates the seed (BALL_RACE_SEED unless --seed; "search" takes the first passing seed from 1)
 *          and checks the race rules again
 *       2. writes the recorded race to public/generated/ball-race/<slug>/trace.json
 *       3. finds each racer's theme in the music folders (SHA-1 checked), decodes what the plan needs and
 *          mixes the soundtrack (public/generated/ball-race/<slug>/mix.wav), with measurements
 *       4. renders the picture muted with Remotion, muxes the mix with ffmpeg, then the upload copy
 *          (< 40 MB), a 540p preview (< 6 MB), a contact sheet, a cover and a measurement report
 *
 * The recordings never enter the repository: pass their folders with --music. FFMPEG=<path> replaces the
 * ffmpeg bundled with Remotion.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildCourse } from "../src/ball-race/course.ts";
import {
  MIX_SR,
  addClip,
  addEffects,
  applyGain,
  endCardFade,
  integratedLoudness,
  limit,
  makeBuffer,
  momentaryLoudness,
  peakOf,
  planMusic,
  spanLoudness,
  type MusicClip,
  type PcmSpan,
  type StereoBuffer,
} from "../src/ball-race/mix.ts";
import { judgeRace } from "../src/ball-race/race.ts";
import { BALL_RACE_FIELD } from "../src/ball-race/racers.ts";
import { BALL_RACE_SEED, BALL_RACE_SLUG } from "../src/ball-race/seed.ts";
import { simulateRace } from "../src/ball-race/sim.ts";
import { HOOK_SECONDS, RACE_FPS, buildStory, ordinal, type RaceStory } from "../src/ball-race/story.ts";
import { traceToJson } from "../src/ball-race/trace.ts";
import { encodeStereoPcm16WavBytes } from "../src/shared/wav.ts";
import { decodePng, encodePng } from "./lib/png.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const COMPOSITION = "BallRaceLanguages";
const UPLOAD_MAX_MB = 40;
const PREVIEW_MAX_MB = 6;
/** Race themes are levelled to this, the winner's ending to FINALE_LUFS, the master to MASTER_LUFS. */
const THEME_LUFS = -17;
const FINALE_LUFS = -15;
const MASTER_LUFS = -14.5;
const CEILING = 0.81; // -1.8 dBFS, inter-sample peaks included

class Fail extends Error {}

function arg(argv: readonly string[], name: string): string | null {
  const i = argv.indexOf(`--${name}`);
  if (i >= 0 && argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")) return argv[i + 1];
  const eq = argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.slice(name.length + 3) : null;
}

const log = (s: string) => console.log(`[ball-race] ${s}`);
const db = (v: number) => 20 * Math.log10(Math.max(1e-12, v));
const mb = (p: string) => statSync(p).size / 1e6;

// ------------------------------------------------------------------------------------------------------
// search

function search(argv: readonly string[]): number[] {
  const from = Number(arg(argv, "from") ?? 1);
  const count = Number(arg(argv, "count") ?? 3000);
  const want = Number(arg(argv, "want") ?? 10);
  const course = buildCourse();
  const passed: number[] = [];
  let found = 0;
  let tried = 0;
  const t0 = performance.now();
  for (let seed = from; seed < from + count && found < want; seed++) {
    tried++;
    // cheap first pass: the rules that only need the first two finishers
    const quick = judgeRace(simulateRace(seed, { course, stopAfterFinishers: 2 }));
    const early = quick.why.filter((w) => !w.includes("never finished") && !w.startsWith("spread"));
    if (early.length) continue;
    const full = judgeRace(simulateRace(seed, { course }));
    if (!full.ok) continue;
    found++;
    passed.push(seed);
    const lc = full.lead.changes.map((c) => `${c.t.toFixed(2)}`).join(", ");
    const names = full.order.map((r) => BALL_RACE_FIELD.racers[r].name).join(" > ");
    log(`PASS seed ${seed}: race ${full.raceSeconds.toFixed(2)} s, margin ${full.margin.toFixed(3)} s, spread ${full.spread.toFixed(1)} s, lead changes at ${lc}; ${names}`);
  }
  log(`searched ${tried} seeds from ${from} in ${((performance.now() - t0) / 1000).toFixed(0)} s: ${found} passed`);
  return passed;
}

// ------------------------------------------------------------------------------------------------------
// tools

function ffmpeg(args: readonly string[], capture = false): string {
  const bin = process.env.FFMPEG;
  const r = bin
    ? spawnSync(bin, ["-hide_banner", ...args], { encoding: "utf8", maxBuffer: 1 << 26 })
    : spawnSync(join(root, "node_modules/.bin/remotion"), ["ffmpeg", "-hide_banner", ...args], { encoding: "utf8", maxBuffer: 1 << 26 });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Fail(`ffmpeg failed (${r.status}): ${(r.stderr || "").slice(-1500)}`);
  return capture ? `${r.stdout}\n${r.stderr}` : "";
}

function readWav(bytes: Buffer): { left: Float32Array; right: Float32Array } {
  let off = 12;
  let fmt = 0;
  let ch = 0;
  let bits = 0;
  while (off + 8 <= bytes.length) {
    const id = bytes.toString("latin1", off, off + 4);
    const size = bytes.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === "fmt ") {
      fmt = bytes.readUInt16LE(body);
      ch = bytes.readUInt16LE(body + 2);
      bits = bytes.readUInt16LE(body + 14);
      if (fmt === 0xfffe) fmt = bytes.readUInt16LE(body + 24);
    } else if (id === "data") {
      const avail = size === 0xffffffff ? bytes.length - body : Math.min(size, bytes.length - body);
      const per = bits / 8;
      const frames = Math.floor(avail / (per * ch));
      const left = new Float32Array(frames);
      const right = new Float32Array(frames);
      const read = (o: number) =>
        fmt === 3 ? bytes.readFloatLE(o) : bits === 24 ? bytes.readIntLE(o, 3) / 8388608 : bits === 32 ? bytes.readInt32LE(o) / 2147483648 : bytes.readInt16LE(o) / 32768;
      for (let i = 0; i < frames; i++) {
        const o = body + i * per * ch;
        left[i] = read(o);
        right[i] = ch > 1 ? read(o + per) : left[i];
      }
      return { left, right };
    }
    off = body + size + (size % 2);
  }
  throw new Fail("WAV without data");
}

function decodeSpan(file: string, from: number, seconds: number, work: string): PcmSpan {
  const wav = join(work, `span-${createHash("sha1").update(`${file}|${from}|${seconds}`).digest("hex").slice(0, 10)}.wav`);
  if (!existsSync(wav)) {
    ffmpeg(["-v", "error", "-y", "-ss", from.toFixed(3), "-t", seconds.toFixed(3), "-i", file, "-vn", "-ac", "2", "-ar", String(MIX_SR), "-c:a", "pcm_s24le", wav]);
  }
  const { left, right } = readWav(readFileSync(wav));
  return { from, left, right };
}

function sha1Of(path: string): string {
  return createHash("sha1").update(readFileSync(path)).digest("hex");
}

/** Finds `<folder>/<file>` in one of the music folders (or directly inside one). */
function findRecording(dirs: readonly string[], rel: string): string {
  for (const d of dirs) {
    for (const p of [join(d, rel), join(d, basename(rel))]) if (existsSync(p)) return p;
  }
  throw new Fail(`recording ${rel} not found in ${dirs.join(", ")}`);
}

// ------------------------------------------------------------------------------------------------------
// soundtrack

interface MixReport {
  readonly clips: readonly MusicClip[];
  readonly themes: { racer: number; file: string; used: number; lufs: number; gainDb: number }[];
  readonly finale: { lufs: number; gainDb: number; src0: number } | null;
  readonly knocks: number;
  readonly masterGainDb: number;
  readonly limiterDb: number;
  readonly lufs: number;
  readonly peakDb: number;
  readonly clippedSamples: number;
  readonly crossfades: string[];
  readonly effectsVsMusicDb: number;
}

function mixSoundtrack(story: RaceStory, musicDirs: readonly string[], work: string): { wav: Uint8Array; buf: StereoBuffer; report: MixReport } {
  const racers = BALL_RACE_FIELD.racers;
  const videoSeconds = story.totalFrames / RACE_FPS;
  const clips = planMusic(story, racers.map((r) => r.theme), videoSeconds);
  const music = makeBuffer(videoSeconds);
  const themes: MixReport["themes"] = [];
  let finale: MixReport["finale"] = null;
  for (let r = 0; r < racers.length; r++) {
    const mine = clips.filter((c) => c.racer === r);
    if (!mine.length) continue;
    const theme = racers[r].theme;
    const file = findRecording(musicDirs, theme.file);
    const sha = sha1Of(file);
    if (sha !== theme.sha1) throw new Fail(`${theme.file}: SHA-1 ${sha}, expected ${theme.sha1} (not the pinned recording)`);
    const body = mine.filter((c) => c.kind === "theme");
    if (body.length) {
      const used = body.reduce((s, c) => s + (c.t1 - c.t0), 0);
      const span = decodeSpan(file, theme.bodyStart, used + 1, work);
      // level on at least 8 s so a short lead is levelled like a long one
      const lufs = spanLoudness(decodeSpan(file, theme.bodyStart, Math.max(8, used) + 1, work), theme.bodyStart, theme.bodyStart + Math.max(8, used));
      const gain = 10 ** ((THEME_LUFS - lufs) / 20);
      for (const c of body) addClip(music, c, [span], gain);
      themes.push({ racer: r, file: theme.file, used, lufs, gainDb: db(gain) });
    }
    const end = mine.find((c) => c.kind === "finale");
    if (end) {
      const len = Math.min(end.t1 - end.t0, theme.finalChord + 8 - end.src0);
      const span = decodeSpan(file, end.src0, len, work);
      const lufs = spanLoudness(span, end.src0, theme.finalChord + 1);
      const gain = 10 ** ((FINALE_LUFS - lufs) / 20);
      addClip(music, end, [span], gain);
      finale = { lufs, gainDb: db(gain), src0: end.src0 };
    }
  }
  const fx = makeBuffer(videoSeconds);
  const { knocks } = addEffects(fx, story);
  const sceneEnd = story.sceneFrames / RACE_FPS;
  const musicLufs = integratedLoudness(music, HOOK_SECONDS, sceneEnd);
  const fxLufs = integratedLoudness(fx, HOOK_SECONDS, sceneEnd);
  const buf = makeBuffer(videoSeconds);
  for (let i = 0; i < buf.left.length; i++) {
    buf.left[i] = music.left[i] + fx.left[i];
    buf.right[i] = music.right[i] + fx.right[i];
  }
  const pre = integratedLoudness(buf, 0, sceneEnd);
  const masterGain = 10 ** ((MASTER_LUFS - pre) / 20);
  applyGain(buf, masterGain);
  const { reducedDb } = limit(buf, CEILING);
  endCardFade(buf, sceneEnd);
  // safety: nothing may clip after the fade either
  let clipped = 0;
  for (let i = 0; i < buf.left.length; i++) if (Math.abs(buf.left[i]) >= 0.999 || Math.abs(buf.right[i]) >= 0.999) clipped++;

  // crossfade check: level just before, across and just after each lead change
  const crossfades: string[] = [];
  const mom = momentaryLoudness(buf);
  const at = (t: number) => mom[Math.max(0, Math.min(mom.length - 1, Math.round((t - 0.2) / 0.1)))];
  for (const c of story.lead.changes) {
    const t = HOOK_SECONDS + c.t;
    const before = at(t - 0.6);
    const across = Math.min(at(t - 0.1), at(t), at(t + 0.1));
    const after = at(t + 0.6);
    crossfades.push(`${t.toFixed(2)} s (${racers[c.from].name} -> ${racers[c.to].name}): ${before.toFixed(1)} / ${across.toFixed(1)} / ${after.toFixed(1)} LUFS (before / lowest across / after)`);
  }
  return {
    wav: encodeStereoPcm16WavBytes(buf.left, buf.right, MIX_SR),
    buf,
    report: {
      clips,
      themes,
      finale,
      knocks,
      masterGainDb: db(masterGain),
      limiterDb: reducedDb,
      lufs: integratedLoudness(buf, 0, sceneEnd),
      peakDb: db(peakOf(buf)),
      clippedSamples: clipped,
      crossfades,
      effectsVsMusicDb: fxLufs - musicLufs,
    },
  };
}

// ------------------------------------------------------------------------------------------------------
// video outputs

const BT709 = ["-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"];

function encodeToSize(src: string, mixWav: string, out: string, work: string, seconds: number, maxMb: number, audioKbps: number, scale: string | null): void {
  const videoKbps = Math.max(300, Math.min(12000, Math.floor(((maxMb * 0.93 * 8e6) / seconds - audioKbps * 1000) / 1000)));
  const vf = scale ? ["-vf", scale] : [];
  const pass = join(work, `x264-${basename(out)}`);
  const v = ["-c:v", "libx264", "-preset", "medium", "-b:v", `${videoKbps}k`, "-maxrate", `${Math.round(videoKbps * 1.6)}k`, "-bufsize", `${videoKbps * 3}k`, ...BT709, "-passlogfile", pass];
  ffmpeg(["-v", "error", "-y", "-i", src, ...vf, "-an", ...v, "-pass", "1", "-f", "null", "-"]);
  ffmpeg(["-v", "error", "-y", "-i", src, "-i", mixWav, "-map", "0:v:0", "-map", "1:a:0", ...vf, ...v, "-pass", "2", "-c:a", "aac", "-b:a", `${audioKbps}k`, "-shortest", "-movflags", "+faststart", out]);
  for (const f of readdirSync(work)) if (f.startsWith(basename(pass))) rmSync(join(work, f), { force: true });
}

function bestLag(a: StereoBuffer, ref: StereoBuffer, at: number, len: number, maxLag: number): { lag: number; corr: number } {
  const s = Math.round(at * MIX_SR);
  const m = Math.round(len * MIX_SR);
  let best = -Infinity;
  let bestLagV = 0;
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
      bestLagV = lag;
    }
  }
  return { lag: bestLagV, corr: best };
}

function syncCheck(file: string, mix: StereoBuffer, probes: number[], work: string): string {
  const wav = join(work, `${basename(file)}.check.wav`);
  ffmpeg(["-v", "error", "-y", "-i", file, "-vn", "-ac", "2", "-ar", String(MIX_SR), "-c:a", "pcm_s24le", wav]);
  const got = readWav(readFileSync(wav));
  rmSync(wav, { force: true });
  const r = probes.map((t) => bestLag(got, mix, t, 0.8, 2400));
  const ok = r.every((x) => Math.abs(x.lag) <= 48 && x.corr > 0.85);
  return `${basename(file)}: lag ${r.map((x) => x.lag).join(", ")} samples, correlation >= ${Math.min(...r.map((x) => x.corr)).toFixed(3)}: ${ok ? "PASS" : "FAIL"}`;
}

function loudnessOfFile(file: string): string {
  const txt = ffmpeg(["-nostats", "-i", file, "-vn", "-af", "loudnorm=print_format=json", "-f", "null", "-"], true);
  const get = (k: string) => /"input_(i|tp|lra)"/.test(txt) ? (new RegExp(`"${k}"\\s*:\\s*"(-?[\\d.]+|-?inf)"`).exec(txt)?.[1] ?? "?") : "?";
  return `${basename(file)}: ${get("input_i")} LUFS integrated, true peak ${get("input_tp")} dBTP, range ${get("input_lra")} LU`;
}

/** 12 frames, 6 x 2, each labelled with its time; built from PNG frames (the bundled ffmpeg cannot tile). */
function contactSheet(video: string, times: number[], out: string, work: string): void {
  const tw = 360;
  const th = 640;
  const cols = 6;
  const gut = 6;
  const rows = Math.ceil(times.length / cols);
  const W = cols * tw + (cols + 1) * gut;
  const H = rows * th + (rows + 1) * gut;
  const sheet = Buffer.alloc(W * H * 3, 24);
  times.forEach((t, k) => {
    const png = join(work, `sheet-${k}.png`);
    ffmpeg(["-v", "error", "-y", "-ss", t.toFixed(3), "-i", video, "-frames:v", "1", "-vf", `scale=${tw}:${th}:flags=lanczos`, "-pix_fmt", "rgb24", "-c:v", "png", png]);
    const img = decodePng(readFileSync(png));
    rmSync(png, { force: true });
    const x0 = gut + (k % cols) * (tw + gut);
    const y0 = gut + Math.floor(k / cols) * (th + gut);
    for (let y = 0; y < th; y++) img.data.copy(sheet, ((y0 + y) * W + x0) * 3, y * tw * 3, (y + 1) * tw * 3);
  });
  const png = join(work, "sheet.png");
  writeFileSync(png, encodePng({ width: W, height: H, data: sheet }));
  ffmpeg(["-v", "error", "-y", "-i", png, "-frames:v", "1", "-q:v", "3", out]);
  rmSync(png, { force: true });
}

// ------------------------------------------------------------------------------------------------------

function describeRace(story: RaceStory): string[] {
  const racers = BALL_RACE_FIELD.racers;
  const lines: string[] = [];
  const first = story.lead.first;
  lines.push(`seed ${story.trace.seed}; gate order left to right: ${story.trace.slots.map((r) => racers[r].name).join(", ")}`);
  if (first) lines.push(`first clear leader: ${racers[first.racer].name} at ${(HOOK_SECONDS + first.t).toFixed(2)} s video time (race ${first.t.toFixed(2)} s)`);
  story.lead.changes.forEach((c, i) =>
    lines.push(`lead change ${i + 1}: ${racers[c.from].name} -> ${racers[c.to].name} at ${(HOOK_SECONDS + c.t).toFixed(2)} s video time (race ${c.t.toFixed(2)} s)`),
  );
  story.order.forEach((r, i) => {
    const t = story.finishT[r];
    lines.push(`${ordinal(i + 1)}: ${racers[r].name}, crossed at race ${t.toFixed(3)} s${i ? ` (+${(t - story.finishT[story.order[0]]).toFixed(3)} s)` : ""}`);
  });
  return lines;
}

/** Twelve moments: the hook, the start, every lead change (up to five), mid-race fill, the finish, the results, the end card. */
export function sheetMoments(story: RaceStory, seconds: number): number[] {
  const win = story.winFrame / RACE_FPS;
  const fixed = [0.5, HOOK_SECONDS + 0.2, win - 0.8, win + 0.8, story.resultsFrame / RACE_FPS + 2.4, seconds - 1.2];
  const changes = story.lead.changes.filter((c) => HOOK_SECONDS + c.t < win - 1.5).map((c) => HOOK_SECONDS + c.t + 0.4).slice(0, 5);
  const picked = [...fixed, ...changes];
  // fill the race with evenly spread moments, keeping every pick at least 1.5 s from the others
  for (let k = 1; picked.length < 12 && k < 40; k++) {
    const t = HOOK_SECONDS + 1 + ((win - HOOK_SECONDS - 2) * ((k * 0.618034) % 1));
    if (picked.every((p) => Math.abs(p - t) >= 1.5)) picked.push(t);
  }
  return picked.sort((a, b) => a - b).slice(0, 12);
}

async function render(argv: readonly string[]): Promise<void> {
  // --seed search: use the first seed, counting up from --from (default 1), that passes every rule
  const seedArg = arg(argv, "seed");
  const seed = seedArg === "search" ? search([...argv.filter((a) => a !== "--want"), "--want", "1"])[0] : Number(seedArg ?? BALL_RACE_SEED);
  if (!Number.isFinite(seed)) throw new Fail("no seed passed the rules");
  const slug = BALL_RACE_SLUG;
  const out = resolve(arg(argv, "out") ?? join(root, "out", "ball-race"));
  const musicArg = arg(argv, "music");
  // stills are a quick look: they never start the full render
  const doRender = !argv.includes("--no-render") && arg(argv, "stills") === null;
  const concurrency = Number(arg(argv, "concurrency") ?? 2);
  const gen = join(root, "public", "generated", "ball-race", slug);
  const work = join(root, "out", "ball-race-work");
  for (const d of [out, gen, work]) mkdirSync(d, { recursive: true });

  // 1-2. the race
  const course = buildCourse();
  const trace = simulateRace(seed, { course });
  const judged = judgeRace(trace);
  if (!judged.ok) {
    // stills of any seed are allowed (to look at the course); a clip only from a seed that passes
    if (doRender || musicArg) throw new Fail(`seed ${seed} breaks the race rules: ${judged.why.join("; ")}`);
    log(`warning: seed ${seed} breaks the race rules (${judged.why.join("; ")}); stills only`);
  }
  const story = buildStory(trace, course);
  writeFileSync(join(gen, "trace.json"), traceToJson(trace));
  const props = join(gen, "props.json");
  writeFileSync(props, JSON.stringify({ slug, totalFrames: story.totalFrames }));
  const race = describeRace(story);
  race.forEach((l) => log(l));
  log(`${story.totalFrames} frames (${(story.totalFrames / RACE_FPS).toFixed(2)} s); winner frame ${story.winFrame}, results ${story.resultsFrame}, end card ${story.sceneFrames}`);

  // 3. soundtrack
  const mixWav = join(gen, "mix.wav");
  let mixReport: MixReport | null = null;
  let mixBuf: StereoBuffer | null = null;
  if (musicArg) {
    const dirs = musicArg.split(",").map((d) => resolve(d));
    const m = mixSoundtrack(story, dirs, work);
    writeFileSync(mixWav, m.wav);
    mixReport = m.report;
    mixBuf = m.buf;
    log(`mix: ${m.report.lufs.toFixed(1)} LUFS, peak ${m.report.peakDb.toFixed(2)} dBFS, limiter ${m.report.limiterDb.toFixed(1)} dB, ${m.report.knocks} bounce sounds, clipped samples ${m.report.clippedSamples}`);
  } else if (!existsSync(mixWav)) {
    const n = Math.ceil((story.totalFrames / RACE_FPS) * MIX_SR);
    writeFileSync(mixWav, encodeStereoPcm16WavBytes(new Float32Array(n), new Float32Array(n), MIX_SR));
    log("no --music: wrote a silent mix (picture checks only)");
  }

  const stillList = arg(argv, "stills");
  const remotion = join(root, "node_modules/.bin/remotion");
  if (stillList) {
    for (const f of stillList.split(",").map(Number)) {
      const png = join(out, `still-${String(f).padStart(4, "0")}.png`);
      const r = spawnSync(remotion, ["still", "src/index.ts", COMPOSITION, png, `--props=${props}`, `--frame=${f}`, "--log=error"], { cwd: root, stdio: "inherit", env: process.env });
      if (r.status !== 0) throw new Fail(`remotion still exited with ${r.status}`);
    }
  }

  const report: string[] = ["Ball race: measurement report (written by scripts/ball-race.ts)", "", ...race, ""];
  if (mixReport) {
    const racers = BALL_RACE_FIELD.racers;
    report.push("Music plan (video time):");
    for (const c of mixReport.clips) report.push(`  ${c.t0.toFixed(2)}-${c.t1.toFixed(2)} s ${racers[c.racer].name} ${c.kind}, from ${c.src0.toFixed(2)} s of the recording`);
    for (const t of mixReport.themes) report.push(`  ${racers[t.racer].name}: ${t.file}, ${t.used.toFixed(1)} s used, measured ${t.lufs.toFixed(1)} LUFS, gain ${t.gainDb.toFixed(1)} dB`);
    if (mixReport.finale) report.push(`  ending: measured ${mixReport.finale.lufs.toFixed(1)} LUFS, gain ${mixReport.finale.gainDb.toFixed(1)} dB`);
    const heard = [...new Set(mixReport.clips.map((c) => c.racer))];
    report.push("Themes heard, with their courtesy credits (no licence here requires one):");
    for (const r of heard) report.push(`  ${racers[r].name}: ${racers[r].theme.credit} (${racers[r].theme.licence}; ${racers[r].theme.source})`);
    report.push(
      `Mix: ${mixReport.lufs.toFixed(1)} LUFS integrated (own BS.1770 meter), sample peak ${mixReport.peakDb.toFixed(2)} dBFS, master gain ${mixReport.masterGainDb.toFixed(1)} dB, limiter at most ${mixReport.limiterDb.toFixed(1)} dB, clipped samples ${mixReport.clippedSamples}`,
      `Bounce sounds: ${mixReport.knocks}; effects bus ${mixReport.effectsVsMusicDb.toFixed(1)} LU against the music bus`,
      "Crossfades (momentary loudness):",
      ...mixReport.crossfades.map((c) => `  ${c}`),
    );
  }

  if (doRender) {
    // 4. picture (muted), then the mix muxed by ffmpeg
    // the muted picture is kept per seed and length; --reuse-picture skips the render when only the sound
    // changed (the caller vouches that the painter did not)
    const video = join(work, `picture-${seed}-${story.totalFrames}.mp4`);
    if (argv.includes("--reuse-picture") && existsSync(video)) {
      log(`reusing the rendered picture ${basename(video)}`);
    } else {
      const t0 = performance.now();
      const r = spawnSync(remotion, ["render", "src/index.ts", COMPOSITION, video, `--props=${props}`, "--muted", "--codec=h264", "--crf=14", `--concurrency=${concurrency}`, "--log=error"], {
        cwd: root,
        stdio: "inherit",
        env: process.env,
      });
      if (r.status !== 0) throw new Fail(`remotion render exited with ${r.status}`);
      log(`rendered ${story.totalFrames} frames in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
    }
    const name = "ball-race-languages";
    const seconds = story.totalFrames / RACE_FPS;
    const master = join(work, `${name}-master.mp4`);
    ffmpeg(["-v", "error", "-y", "-i", video, "-i", mixWav, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-shortest", "-movflags", "+faststart", master]);
    const upload = join(out, `${name}.mp4`);
    encodeToSize(master, mixWav, upload, work, seconds, UPLOAD_MAX_MB - 3, 192, null);
    const preview = join(out, `${name}-540p.mp4`);
    encodeToSize(master, mixWav, preview, work, seconds, PREVIEW_MAX_MB - 0.6, 96, "scale=540:960:flags=lanczos");
    const sheetT = sheetMoments(story, seconds);
    contactSheet(master, sheetT, join(out, `${name}-sheet.jpg`), work);
    // the cover is the hook (the question and the six named balls), so it never gives the winner away
    ffmpeg(["-v", "error", "-y", "-ss", "0.3", "-i", master, "-frames:v", "1", "-q:v", "2", join(out, `${name}-cover.jpg`)]);
    report.push("", "Files:", `  ${basename(upload)}: ${mb(upload).toFixed(1)} MB`, `  ${basename(preview)}: ${mb(preview).toFixed(1)} MB`);
    report.push(`  contact sheet times (s): ${sheetT.map((t) => t.toFixed(1)).join(", ")}`);
    report.push("Loudness of the files (ffmpeg loudnorm):", `  ${loudnessOfFile(upload)}`, `  ${loudnessOfFile(preview)}`);
    if (mixBuf) {
      const probes = [HOOK_SECONDS + 3, ...story.lead.changes.slice(0, 3).map((c) => HOOK_SECONDS + c.t), story.winFrame / RACE_FPS + 1];
      report.push("A/V sync (each file's audio against the mix):", `  ${syncCheck(upload, mixBuf, probes, work)}`, `  ${syncCheck(preview, mixBuf, probes, work)}`);
    }
    if (mb(upload) >= UPLOAD_MAX_MB) throw new Fail(`upload copy is ${mb(upload).toFixed(1)} MB`);
    if (mb(preview) >= PREVIEW_MAX_MB) throw new Fail(`preview is ${mb(preview).toFixed(1)} MB`);
  }
  writeFileSync(join(out, "ball-race-measurements.txt"), report.join("\n") + "\n");
  console.log(report.join("\n"));
}

async function main(): Promise<void> {
  const [cmd, ...argv] = process.argv.slice(2);
  if (cmd === "search") {
    search(argv);
    return;
  }
  if (cmd === "render") return render(argv);
  throw new Fail("usage: ball-race search|render [options]");
}

const isMain = Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Fail ? `FAILED: ${err.message}` : err);
    process.exit(2);
  });
}
