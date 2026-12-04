/**
 * pnpm ring-battle:render --music <file or folder> [--preset <name>] [--licence <file>] [options]
 *
 * Builds the ring battle (three balls race in version 3's field) from any local recording, in one go:
 *  1. decodes the recording and finds its cue sheet with version 3's cue detection (the excerpt, the attack of the
 *     final chord, beats and strong onsets), written as JSON and text;
 *  2. times the field to the music exactly as version 3 does and searches seeds (real physics, nothing scripted)
 *     for a real race: the final escape breaks the last ring on the final chord (within one frame), the lead
 *     changes at least twice and again in the last third, and the win is narrow. The ranking never looks at WHICH
 *     ball wins;
 *  3. mixes the soundtrack (about 20 % while no ball escapes, full on every escape, back over about 0.6 s);
 *  4. renders the picture (Remotion, muted), muxes the soundtrack with ffmpeg and checks A/V sync by cross-
 *     correlation, then writes the master, the upload copy (under 40 MB), a preview, a contact sheet, a cover, the
 *     credit line and <name>-race.txt (the race, the ending rule, the envelope, loudness and sync). A take that
 *     misses the ending rule or the sync check fails loudly.
 *
 * Options as `pnpm ring-escape:render` (scripts/ring-escape-3.ts): --out <dir> --private-dir <dir> --seed <n>
 *   --seeds <max> --want <n> --workers <n> --concurrency <n> --preview-width <px> --preview-max-mb <MB>
 *   --until <time> --stand-in <label> --no-render --keep-work. The licence gate is the same.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cueSheetText, detectCues, formatTime, type CueSheet } from "../src/ring-escape-3/cues.ts";
import { envelopeTiming, pentaBase, SR, type Envelope, type MixResult } from "../src/ring-escape-3/mix.ts";
import { monoOf, slicePcm } from "../src/ring-escape-3/pcm.ts";
import { findPreset, licenceGate, presetForFile, presetProblems, tuningOf, type Preset } from "../src/ring-escape-3/presets.ts";
import { escapeMoments, nearestGap, type TakeCues } from "../src/ring-escape-3/search.ts";
import { formatInt } from "../src/ring-escape-3/sim.ts";
import { mixBattle } from "../src/ring-battle/mix.ts";
import { CONTESTANTS, DISCLAIMER, HOOK_LINES } from "../src/ring-battle/paint.ts";
import { END_CARD_SECONDS, RING_BATTLE_FPS, RING_BATTLE_ID, type RingBattleProps } from "../src/ring-battle/RingBattleShell.tsx";
import { burstsOf, DEFAULT_BATTLE_RULES, lastThirdStart, scoreBattle, type BattleRules, type BattleScore } from "../src/ring-battle/score.ts";
import { battleParams } from "../src/ring-battle/setup.ts";
import { battleToJson, HIT_MIN_GAP, HIT_MIN_SPEED, noticeableClashes, simulateBattle, type BattleParams, type BattleTrace } from "../src/ring-battle/sim.ts";
import { describeBattle, rankFound, searchBattleSeeds, type BattleFound } from "./ring-battle-search.ts";
import {
  contactSheet,
  decode,
  encodeCrf,
  encodeToSize,
  Fail,
  ffmpeg,
  loudnessOfFile,
  parseArgs,
  resolveMusic,
  syncCheck,
  takeCuesOf,
  UPLOAD_MAX_MB,
} from "./ring-escape-3.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const NAMES = CONTESTANTS.map((c) => c.name);
const sha1 = (path: string) => createHash("sha1").update(readFileSync(path)).digest("hex");
const mb = (path: string) => statSync(path).size / 1e6;
const log = (s: string) => console.log(`[ring-battle] ${s}`);
const name = (i: number) => NAMES[i] ?? `ball ${i}`;

/** Twelve moments for the contact sheet: the start, the first escape, lead changes, the big bursts, the finish, the winner, the end card. */
export function battleSheetMoments(trace: BattleTrace, take: TakeCues, s: BattleScore, totalSec: number): number[] {
  const esc = trace.escapes.filter((e) => e.t <= take.sceneSec);
  const bursts = burstsOf(esc, 0.3).filter((b) => b.count >= 50);
  const end = s.lastEscape;
  const wanted = [
    0.4,
    s.firstEscape + 0.15,
    ...s.leadChanges.slice(0, 1).map((l) => l.t + 0.2),
    ...bursts.slice(0, 2).map((b) => b.start + Math.min(0.6, (b.end - b.start) / 2)),
    ...s.leadChanges.filter((l) => l.t >= lastThirdStart(take)).map((l) => l.t + 0.12),
    end - 0.25,
    end + 1.0,
    totalSec - 1.2,
  ];
  const pts: number[] = [];
  for (const t of wanted.map((x) => Math.max(0, Math.min(totalSec - 0.05, x))).sort((a, b) => a - b)) if (!pts.length || t - pts[pts.length - 1] >= 0.4) pts.push(t);
  // fill the quiet stretches evenly, then keep twelve
  while (pts.length < 12) {
    let gi = 0;
    for (let i = 1; i < pts.length; i++) if (pts[i] - pts[i - 1] > pts[gi + 1] - pts[gi]) gi = i - 1;
    pts.splice(gi + 1, 0, (pts[gi] + pts[gi + 1]) / 2);
  }
  while (pts.length > 12) {
    let gi = 1;
    for (let i = 2; i < pts.length - 1; i++) if (pts[i + 1] - pts[i - 1] < pts[gi + 1] - pts[gi - 1]) gi = i;
    pts.splice(gi, 1);
  }
  return pts;
}

/**
 * The cover: just before the last lead change in the last third, while the chaser is closing in (the scores are
 * close and nothing gives the winner away); with no late lead change, just before the final escape.
 */
export function coverMoment(take: TakeCues, s: BattleScore): number {
  const late = s.leadChanges.filter((l) => l.t >= lastThirdStart(take));
  const t = late.length ? late[late.length - 1].t - 0.12 : s.lastEscape - 0.3;
  return Math.max(0, Math.min(s.lastEscape - 0.05, t));
}

/**
 * The one-line caption, from the race. It does not name the winner (the video's payoff), and every clause is true:
 * the number of lead changes, and "the last one in the final second" only when it was.
 */
export function captionOf(trace: BattleTrace, s: BattleScore): string {
  const [l1, l2] = HOOK_LINES(trace.params.nRings, trace.params.balls);
  const question = `${l1} ${l2.charAt(0).toUpperCase()}${l2.slice(1)}`;
  const n = s.leadChanges.length;
  const late = n > 0 && s.lastLeadChange >= s.lastEscape - 1;
  const story = n ? `${n} lead change${n === 1 ? "" : "s"}${late ? ", the last one in the final second" : ""}.` : "No lead change.";
  return `${question} ${story} Real physics from one seed, nothing scripted. Just physics, not a benchmark.`;
}

export function raceReport(o: {
  preset: Preset;
  cues: CueSheet;
  take: TakeCues;
  trace: BattleTrace;
  s: BattleScore;
  rules: BattleRules;
  mix: MixResult;
  env: Envelope;
  sync: string[];
  loud: { i: number; tp: number; lra: number } | null;
  searched: string;
}): { text: string; endingOk: boolean } {
  const { cues, take, trace, s, rules, mix } = o;
  const fps = RING_BATTLE_FPS;
  const esc = trace.escapes.filter((e) => e.t <= take.sceneSec);
  const endingOk = s.ok && Math.abs(s.hitError) <= rules.hitFrames / fps + 1e-9;
  const et = envelopeTiming(
    mix.gain,
    esc.map((e) => e.t),
    o.env,
  );
  const third = lastThirdStart(take);
  const tol = rules.beatFrames / fps + 1e-9;
  const bursts = burstsOf(esc, 0.3).filter((b) => b.count >= 20);
  const lines = [
    `Race report: ring battle to ${o.preset.title}${o.preset.composer ? `, ${o.preset.composer}` : ""} (preset ${o.preset.name}), seed ${trace.seed}`,
    `Seed search: ${o.searched}`,
    `Field: version 3's, timed to the music (gap wedges overlap fully at ${trace.params.alignT.toFixed(2)} s, open from ${(trace.params.alignT - trace.params.gap / (2 * trace.params.delta)).toFixed(2)} s); ${trace.params.nRings.toLocaleString("en-US")} rings; ${trace.params.balls} balls at ${trace.params.ballSpeed} px/s that bounce off each other`,
    "",
    `Result: ${s.final.map((v, i) => `${name(i)} ${formatInt(v)}`).join(", ")}: ${s.winner >= 0 ? `${name(s.winner)} wins by ${formatInt(s.margin)} ring${s.margin === 1 ? "" : "s"}` : "a tie"}`,
    `Ending rule (the final escape breaks the last ring on the attack of the final chord, within ${rules.hitFrames} frame = ${((rules.hitFrames / fps) * 1000).toFixed(1)} ms): ${endingOk ? "PASS" : "FAIL"}`,
    `  final escape ${s.lastEscape.toFixed(4)} s (ring ${formatInt(esc.length)} of ${formatInt(trace.params.nRings)}, by ${name(esc[esc.length - 1]?.ball ?? -1)}), final chord ${take.resolution.toFixed(4)} s (${formatTime(cues.resolution.t)} in the track): ${s.hitError >= 0 ? "+" : ""}${(s.hitError * 1000).toFixed(1)} ms`,
    `  then the winner holds ${(take.sceneSec - s.lastEscape).toFixed(2)} s while the last chord rings at full volume (to ${take.sceneSec.toFixed(2)} s)`,
    "",
    `First escape: ${s.firstEscape.toFixed(2)} s, by ${name(esc[0]?.ball ?? -1)}`,
    `Lead changes: ${s.leadChanges.length} (${s.lateLeadChanges} in the last third, from ${third.toFixed(2)} s); ${s.leaders} of ${trace.params.balls} led at some point`,
    ...s.leadChanges.map((l) => `  ${l.t.toFixed(3)} s: ${name(l.to)} passes ${name(l.from)} (${l.scores.map((v, i) => `${name(i)} ${formatInt(v)}`).join(", ")})`),
    `Bursts of 20 or more by one ball:`,
    ...bursts.map((b) => `  ${b.start.toFixed(2)}-${b.end.toFixed(2)} s: ${name(b.ball)} ${formatInt(b.count)} in a row`),
    `Bounces ${trace.bounces.filter((b) => b.t <= take.sceneSec).length}; ball-to-ball contacts ${trace.clashes.filter((c) => c.t <= take.sceneSec).length}, of which ${noticeableClashes(trace.clashes).filter((c) => c.t <= take.sceneSec).length} are hits (${HIT_MIN_SPEED} px/s or faster, one per pair per ${HIT_MIN_GAP} s) that get a flash and a knock`,
    `Escape moments (first of each burst) on a beat or strong onset, within ${rules.beatFrames} frames: ${s.beatHits} of ${s.moments}; all escapes: ${esc.filter((e) => nearestGap(take.targets ?? [], e.t) <= tol).length} of ${esc.length}`,
    "",
    `Envelope (measured on the gain applied to the music): full within ${et.riseMs.toFixed(1)} ms of every escape; back to ${(o.env.quietGain * 100).toFixed(0)} % ${et.easeMs.toFixed(0)} ms after an isolated escape`,
    `  while no ball escapes the mix measures ${mix.quietLufs.toFixed(1)} LUFS where the same stretches of music at full would measure ${mix.musicQuietLufs.toFixed(1)} LUFS: ${(mix.musicQuietLufs - mix.quietLufs).toFixed(1)} LU quieter (K-weighted, event sounds included)`,
    `  at full (escapes) ${mix.fullLufs.toFixed(1)} LUFS (the music alone there ${mix.musicFullLufs.toFixed(1)} LUFS); mix peak ${mix.peakDb.toFixed(2)} dBFS`,
    o.loud ? `  master: ${o.loud.i.toFixed(1)} LUFS integrated, true peak ${o.loud.tp.toFixed(1)} dBTP, loudness range ${o.loud.lra.toFixed(1)} LU` : "  master: not rendered",
    "",
    "A/V sync (the picture is rendered muted and the mix is muxed by ffmpeg; measured by cross-correlating each file's audio with the mix):",
    ...(o.sync.length ? o.sync.map((x) => `  ${x}`) : ["  not rendered"]),
    "",
    `Caption: ${captionOf(trace, s)}`,
  ];
  return { text: lines.join("\n") + "\n", endingOk };
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const args = parseArgs(argv);
  const given = (k: string) => argv.some((a) => a === `--${k}` || a.startsWith(`--${k}=`));
  if (!given("out")) args.out = join(root, "out", "ring-battle");
  if (!given("private-dir")) args.privateDir = join(root, "out", "ring-battle-private");
  const music = resolveMusic(args.music);
  const preset = args.preset ? findPreset(args.preset) : presetForFile(basename(music));
  const problems = presetProblems(preset);
  if (problems.length) throw new Fail(`preset problems: ${problems.join("; ")}`);
  const tuning = tuningOf(preset);
  if (args.licence && (!existsSync(args.licence) || statSync(args.licence).size === 0)) throw new Fail(`--licence ${args.licence}: missing or empty`);
  const musicSha1 = sha1(music);
  const gate = licenceGate(preset, musicSha1, args.licence ? resolve(args.licence) : null);
  const outName = `ring-battle-${preset.name}` + (args.standIn ? "-STAND-IN" : "");
  const outDir = gate.full ? args.out : args.privateDir;
  const work = join(root, "out", "ring-battle-work", outName);
  const gen = join(root, "public", "generated", "ring-battle", outName);
  for (const d of [outDir, work, gen]) mkdirSync(d, { recursive: true });
  log(`music ${basename(music)} (SHA-1 ${musicSha1}); preset ${preset.name}; ${gate.reason}`);
  log(`outputs -> ${outDir}`);

  // 1. decode and analyse (version 3's cue detection)
  let pcm = decode(music, join(work, "decoded.wav"));
  if (args.until !== null) pcm = slicePcm(pcm, 0, Math.min(args.until, pcm.left.length / SR));
  const { cues } = detectCues(monoOf(pcm), SR, tuning);
  const header = [
    `Cue sheet: ${preset.title}${preset.composer ? `, ${preset.composer}` : ""}${preset.performer ? `, ${preset.performer}` : ""} (preset ${preset.name})`,
    `File ${basename(music)}, SHA-1 ${musicSha1}${args.until !== null ? `, used up to ${formatTime(args.until)} (--until)` : ""}`,
    `Licence gate: ${gate.reason}`,
  ];
  writeFileSync(join(outDir, `${outName}-cues.txt`), cueSheetText(cues, header));
  writeFileSync(join(outDir, `${outName}-cues.json`), JSON.stringify({ preset: preset.name, file: basename(music), sha1: musicSha1, until: args.until, gate, cues }, null, 1));
  log(`cues: excerpt ${formatTime(cues.excerpt.start)}-${formatTime(cues.excerpt.end)} (${cues.excerpt.seconds.toFixed(2)} s), final chord ${formatTime(cues.resolution.t)}, key ${cues.key.name}`);

  // 2. the race
  const take = takeCuesOf(cues);
  const params: BattleParams = battleParams(take);
  const rules: BattleRules = { ...DEFAULT_BATTLE_RULES };
  const sceneFrames = Math.ceil(take.sceneSec * RING_BATTLE_FPS);
  let seed = args.seed;
  let searched = `seed ${seed} given with --seed (checked against every rule below)`;
  if (seed === null) {
    const found: BattleFound[] = [];
    let from = 1;
    const round = 100_000;
    while (found.length < args.want && from <= args.seeds) {
      const count = Math.min(round, args.seeds - from + 1);
      const r = await searchBattleSeeds({ params, cues: take, rules, from, count, workers: args.workers });
      found.push(...r.found);
      log(`searched seeds ${from}-${from + count - 1} in ${r.seconds.toFixed(0)} s: ${r.found.length} pass (${found.length} so far)`);
      from += count;
    }
    if (!found.length) throw new Fail(`no seed among ${from - 1} passes every rule; search more seeds with --seeds, or say so`);
    found.sort(rankFound);
    writeFileSync(join(work, "candidates.txt"), found.map((f) => describeBattle(f, NAMES)).join("\n") + "\n");
    seed = found[0].seed;
    searched = `seeds 1-${from - 1}: ${found.length} pass every rule; the best-scoring is used`;
    log(`best of ${found.length}: ${describeBattle(found[0], NAMES)}`);
  }
  const trace = simulateBattle(params, seed, sceneFrames);
  const s = scoreBattle(trace, take, rules);
  if (!s.ok) throw new Fail(`seed ${seed} breaks the rules: ${s.why.join("; ")}`);
  writeFileSync(join(gen, "trace.json"), battleToJson(trace));
  log(describeBattle({ seed, s }, NAMES));

  // 3. the soundtrack
  const totalFrames = sceneFrames + END_CARD_SECONDS * RING_BATTLE_FPS;
  const totalSec = totalFrames / RING_BATTLE_FPS;
  const env: Envelope = { quietGain: tuning.quietGain, easeSeconds: tuning.easeSeconds, attackSeconds: 0.012 };
  const excerpt = slicePcm(pcm, cues.excerpt.start, cues.excerpt.end);
  const mix = mixBattle(trace, excerpt, take.sceneSec, totalSec, env, pentaBase(cues.key.tonic, cues.key.mode));
  const mixWav = join(gen, "mix.wav");
  writeFileSync(mixWav, mix.wav);
  log(`mix: peak ${mix.peakDb.toFixed(2)} dBFS, ${mix.loudness.toFixed(1)} LUFS; quiet ${mix.quietLufs.toFixed(1)} LUFS, at full ${mix.fullLufs.toFixed(1)} LUFS`);
  if (preset.credit) writeFileSync(join(outDir, `${outName}-credit.txt`), preset.credit.split(" / ").join("\n") + "\n");

  const props: RingBattleProps = { slug: outName, sceneFrames, totalFrames, credit: preset.credit, standIn: args.standIn };
  const sync: string[] = [];
  let loud: { i: number; tp: number; lra: number } | null = null;
  let syncOk = true;
  const probes = escapeMoments(trace.escapes.filter((e) => e.t <= take.sceneSec - 1))
    .filter((t, i, a) => i === 0 || t - a[i - 1] > 2)
    .slice(0, 5)
    .concat([s.lastEscape - 0.4]);
  if (args.render) {
    // 4. picture (muted), then the mix muxed by ffmpeg
    const propsFile = join(work, "props.json");
    writeFileSync(propsFile, JSON.stringify(props));
    const video = join(work, "video.mp4");
    const t0 = Date.now();
    const r = spawnSync(
      join(root, "node_modules/.bin/remotion"),
      // a generous load timeout: on a busy machine the trace and fonts can take longer than Remotion's default 30 s
      ["render", "src/index.ts", RING_BATTLE_ID, video, `--props=${propsFile}`, "--muted", "--codec=h264", "--crf=18", `--concurrency=${args.concurrency}`, "--timeout=180000", "--log=error"],
      { cwd: root, stdio: "inherit", env: process.env },
    );
    if (r.status !== 0) throw new Fail(`remotion render exited with ${r.status}`);
    log(`rendered ${totalFrames} frames in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    const master = join(gate.full ? outDir : work, `${outName}.mp4`);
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
    const sheetTimes = battleSheetMoments(trace, take, s, totalSec);
    if (gate.full) {
      const upload = join(outDir, `${outName}-upload.mp4`);
      encodeToSize(master, mixWav, upload, work, totalSec, UPLOAD_MAX_MB - 2, 192, null);
      check(upload);
      const preview = join(outDir, `${outName}-${pw}p.mp4`);
      if (args.previewMaxMb) encodeToSize(master, mixWav, preview, work, totalSec, args.previewMaxMb, 96, scale);
      else encodeCrf(master, mixWav, preview, scale, 22, 160);
      check(preview);
      contactSheet(master, sheetTimes, join(outDir, `${outName}-sheet.jpg`), work);
      ffmpeg(["-v", "error", "-y", "-ss", coverMoment(take, s).toFixed(3), "-i", master, "-frames:v", "1", "-q:v", "2", join(outDir, `${outName}-cover.jpg`)]);
      log(`master ${mb(master).toFixed(1)} MB, upload ${mb(upload).toFixed(1)} MB, preview ${mb(preview).toFixed(1)} MB`);
      if (mb(upload) >= UPLOAD_MAX_MB) throw new Fail(`upload copy is ${mb(upload).toFixed(1)} MB, not under ${UPLOAD_MAX_MB} MB`);
    } else {
      const preview = join(outDir, `${outName}-private-preview.mp4`);
      encodeCrf(master, mixWav, preview, "scale=720:1280:flags=lanczos", 22, 160);
      check(preview);
      contactSheet(master, sheetTimes, join(outDir, `${outName}-sheet.jpg`), work);
      rmSync(master, { force: true });
      log(`private preview ${mb(preview).toFixed(1)} MB (no master, no upload copy: ${gate.reason})`);
    }
  }
  const rep = raceReport({ preset, cues, take, trace, s, rules, mix, env, sync, loud, searched });
  writeFileSync(join(outDir, `${outName}-race.txt`), rep.text);
  console.log(rep.text);
  if (!args.keepWork) rmSync(work, { recursive: true, force: true });
  if (!rep.endingOk) throw new Fail("the take misses the ending rule");
  if (!syncOk) throw new Fail("the A/V sync check failed");
  log("done");
}

const isMain = Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((e) => {
    if (e instanceof Fail) {
      console.error(`[ring-battle] FAILED: ${e.message}`);
      process.exit(2);
    }
    console.error(e);
    process.exit(1);
  });
}
