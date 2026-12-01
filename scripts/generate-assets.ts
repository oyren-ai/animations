import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  synthesize,
  synthesizeCountryMapWav,
  synthesizeDropArenaWav,
  synthesizeStringArenaWav,
  tonesFor,
  waveTones,
} from "../src/audio.ts";
import { auditTrace, simulate, STYLES } from "../src/ball-drop/sim.ts";
import { CODE_REEL_COMPOSITIONS } from "../src/code-reels/index.ts";
import { COMEBACK_COMPOSITIONS, simulateComeback, synthesizeComebackWav } from "../src/comebacks/index.ts";
import { COUNTRY_MAPS } from "../src/country-maps/fourier.ts";
import { buildCombinedDropTimeline, DROP_STYLES, simulateDropArena } from "../src/drop-arenas/sim.ts";
import { GPU_AUDIO_COMPOSITIONS, synthesizeGpuAudioSceneWav } from "../src/gpu-scenes/index.ts";
import { HIT_COMPOSITIONS, synthesizeHitWav } from "../src/hits/index.ts";
import { HIT_SEED } from "../src/hits/types.ts";
import { buildCarpetLoomScore } from "../src/music-carpet/score.ts";
import { buildFireworkMountainKingScore } from "../src/music-fireworks/score.ts";
import { buildRopeHarpScore } from "../src/music-rope-harp/score.ts";
import { synthesizePieceWav } from "../src/music/synth.ts";
import { synthesizePatateWav } from "../src/patate/audio.ts";
import { PATATE_COMPOSITIONS, simulatePatate } from "../src/patate/sim.ts";
import { synthesizeShowcaseWav } from "../src/repo-showcase/audio.ts";
import { SHOWCASE_TOTAL_FRAMES } from "../src/repo-showcase/timing.ts";
import { SETPIECE_COMPOSITIONS } from "../src/setpieces/index.ts";
import { TOTAL_FRAMES, VIDEO } from "../src/settings.ts";
import {
  buildCombinedStringTimeline,
  COMBINED_CLOSING_FRAMES,
  simulateStringRound,
  STRING_ROUNDS,
} from "../src/string-arena/sim.ts";
import { synthesizeSwarmWav } from "../src/swarm/audio.ts";
import { simulateSwarmDefinition, SWARM_DEFINITIONS } from "../src/swarm/themes.ts";
import { generateMidiAssets } from "./generate-midi-assets.ts";
import { synthesizeRingEscape2Audio } from "../src/ring-escape-2/audio.ts";
import { readPcm16Wav } from "../src/ring-escape-2/music.ts";
import {
  RING_FPS as RING2_FPS,
  SCENE_SECONDS as RING2_SCENE_SECONDS,
  TOTAL_FRAMES as RING2_TOTAL_FRAMES,
  TRACE_FILE as RING2_TRACE_FILE,
  simulateRings as simulateRings2,
  traceToJson as ring2TraceToJson,
} from "../src/ring-escape-2/sim.ts";
import { decodeRingEscape2Music } from "./ring-escape-2-music.ts";

function parseOnlyFlag(argv: readonly string[]): string | null {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--only" && argv[i + 1]) return argv[i + 1].trim().toLowerCase();
    if (arg.startsWith("--only=")) return arg.slice("--only=".length).trim().toLowerCase() || null;
  }
  return null;
}

const onlyFilter = parseOnlyFlag(process.argv.slice(2));
const matches = (id: string, slug: string): boolean => {
  if (!onlyFilter) return true;
  const lid = id.toLowerCase();
  const lslug = slug.toLowerCase();
  return lid === onlyFilter || lslug === onlyFilter || lid.includes(onlyFilter) || lslug.includes(onlyFilter);
};

const directory = fileURLToPath(new URL("../public/generated/", import.meta.url));
mkdirSync(directory, { recursive: true });

// Optional local vector emblem atlas (gitignored; defaults to empty {} for MIT procedural badges)
const customLogoJsonPath = process.env.OYREN_BRAND_LOGOS_JSON;
const localLogosPayload = customLogoJsonPath ? readFileSync(customLogoJsonPath, "utf8") : "{}\n";
writeFileSync(new URL("../public/generated/local-logos.json", import.meta.url), localLogosPayload);

const writeWav = (slug: string, bytes: Uint8Array): string => {
  writeFileSync(new URL(`../public/generated/${slug}.wav`, import.meta.url), bytes);
  return createHash("sha256").update(bytes).digest("hex");
};

const results: Record<string, unknown>[] = [];

for (const style of STYLES) {
  if (!matches(style.id, style.slug)) continue;
  const trace = simulate(style.slug);
  const errors = auditTrace(trace);
  if (errors.length) throw new Error(style.id + ": " + errors.join("; "));
  const audioDigest = writeWav(style.slug, synthesize(tonesFor(trace.events)));
  results.push({
    id: style.id,
    seed: style.seed,
    frames: TOTAL_FRAMES,
    eventDigest: createHash("sha256").update(JSON.stringify(trace.events)).digest("hex"),
    audioDigest,
  });
  console.log(`${style.id}: ${trace.events.length} events; ${TOTAL_FRAMES} frames`);
}

if (matches("PendulumWave", "pendulum-wave")) {
  const audioDigest = writeWav("pendulum-wave", synthesize(waveTones()));
  results.push({ id: "PendulumWave", frames: TOTAL_FRAMES, audioDigest });
}

for (const map of COUNTRY_MAPS) {
  if (!matches(map.id, map.slug)) continue;
  const audioDigest = writeWav(map.slug, synthesizeCountryMapWav(map.slug));
  results.push({ id: map.id, frames: TOTAL_FRAMES, audioDigest });
  console.log(`${map.id}: harmonic audio synthesized; ${TOTAL_FRAMES} frames`);
}

for (const round of STRING_ROUNDS) {
  if (!matches(round.id, round.slug)) continue;
  const trace = simulateStringRound(round.slug);
  const totalFrames = trace.totalRoundFrames + COMBINED_CLOSING_FRAMES;
  const audioDigest = writeWav(
    round.slug,
    synthesizeStringArenaWav([{ startFrame: 0, trace }], trace.totalRoundFrames, totalFrames),
  );
  results.push({ id: round.id, seed: round.seed, frames: totalFrames, audioDigest });
  console.log(`${round.id}: ${trace.events.length} events; ${totalFrames} frames`);
}

if (matches("StringArenasCombined", "string-arenas-combined")) {
  const combinedStrings = buildCombinedStringTimeline();
  const audioDigest = writeWav(
    "string-arenas-combined",
    synthesizeStringArenaWav(combinedStrings.rounds, combinedStrings.sceneFrames, combinedStrings.totalFrames),
  );
  results.push({ id: "StringArenasCombined", frames: combinedStrings.totalFrames, audioDigest });
  console.log(`StringArenasCombined: ${combinedStrings.totalFrames} frames (${(combinedStrings.totalFrames / VIDEO.fps).toFixed(2)}s)`);
}

for (const drop of DROP_STYLES) {
  if (!matches(drop.id, drop.slug)) continue;
  const trace = simulateDropArena(drop.slug, "standalone");
  const sceneFrames = trace.frames.length - 1;
  const audioDigest = writeWav(
    drop.slug,
    synthesizeDropArenaWav([{ startFrame: 0, trace }], sceneFrames, trace.totalFrames),
  );
  results.push({ id: drop.id, seed: trace.seed, frames: trace.totalFrames, audioDigest });
  console.log(`${drop.id}: ${trace.events.length} events; ${trace.totalFrames} frames (${(trace.totalFrames / VIDEO.fps).toFixed(2)}s)`);
}

if (matches("BallDropCombined", "ball-drop-combined")) {
  const combinedDrops = buildCombinedDropTimeline();
  const audioDigest = writeWav(
    "ball-drop-combined",
    synthesizeDropArenaWav(combinedDrops.stages, combinedDrops.sceneFrames, combinedDrops.totalFrames),
  );
  results.push({ id: "BallDropCombined", frames: combinedDrops.totalFrames, audioDigest });
  console.log(`BallDropCombined: ${combinedDrops.totalFrames} frames (${(combinedDrops.totalFrames / VIDEO.fps).toFixed(2)}s)`);
}

for (const patate of PATATE_COMPOSITIONS) {
  if (!matches(patate.id, patate.slug)) continue;
  const trace = simulatePatate(patate.slug);
  const audioDigest = writeWav(patate.slug, synthesizePatateWav(trace));
  results.push({ id: patate.id, seed: trace.seed, frames: trace.totalFrames, audioDigest });
  console.log(`${patate.id}: ${trace.events.length} events; bossFrame=${trace.bossMergeFrame}; ${trace.totalFrames} frames (${(trace.totalFrames / VIDEO.fps).toFixed(2)}s)`);
}

for (const gpuScene of GPU_AUDIO_COMPOSITIONS) {
  if (!matches(gpuScene.id, gpuScene.slug)) continue;
  const audioDigest = writeWav(gpuScene.slug, synthesizeGpuAudioSceneWav(gpuScene.slug));
  results.push({ id: gpuScene.id, frames: gpuScene.totalFrames, channels: 2, sampleRate: 48000, audioDigest });
  console.log(`${gpuScene.id}: 48 kHz stereo audio synthesized; ${gpuScene.totalFrames} frames (${(gpuScene.totalFrames / VIDEO.fps).toFixed(2)}s)`);
}

for (const comeback of COMEBACK_COMPOSITIONS) {
  if (!matches(comeback.id, comeback.slug)) continue;
  const trace = simulateComeback(comeback.slug);
  const audioDigest = writeWav(comeback.slug, synthesizeComebackWav(comeback.slug));
  results.push({
    id: comeback.id,
    seed: trace.seed,
    frames: comeback.totalFrames,
    overtakeFrame: trace.overtakeFrame,
    victoryFrame: trace.victoryFrame,
    channels: 2,
    sampleRate: 48000,
    audioDigest,
  });
  console.log(`${comeback.id}: overtake=${trace.overtakeFrame}/${trace.raceFrames}; victory=${trace.victoryFrame}/${trace.raceFrames}; ${comeback.totalFrames} frames (${(comeback.totalFrames / VIDEO.fps).toFixed(2)}s)`);
}

if (matches("AnimationsRepoShowcase", "animations-repo-showcase")) {
  const audioDigest = writeWav("animations-repo-showcase", synthesizeShowcaseWav());
  results.push({ id: "AnimationsRepoShowcase", frames: SHOWCASE_TOTAL_FRAMES, channels: 2, sampleRate: 48000, audioDigest });
  console.log(`AnimationsRepoShowcase: English voice + 48 kHz stereo bed; ${SHOWCASE_TOTAL_FRAMES} frames (${(SHOWCASE_TOTAL_FRAMES / VIDEO.fps).toFixed(2)}s)`);
}

if (!onlyFilter || onlyFilter.includes("midi")) {
  for (const midi of generateMidiAssets()) {
    results.push({
      id: "midi/" + midi.file,
      notes: midi.notes,
      durationSec: Number(midi.durationSec.toFixed(4)),
      midiDigest: midi.midiDigest,
      audioDigest: midi.audioDigest,
    });
  }
}

for (const swarm of SWARM_DEFINITIONS) {
  if (!matches(swarm.id, swarm.slug)) continue;
  const trace = simulateSwarmDefinition(swarm.slug);
  const audioDigest = writeWav(swarm.slug, synthesizeSwarmWav(trace, swarm));
  results.push({ id: swarm.id, seed: swarm.config.seed, frames: trace.totalFrames, audioDigest });
  console.log(`${swarm.id}: ${trace.events.length} events; winFrame=${trace.winFrame}; ${trace.totalFrames} frames (${(trace.totalFrames / VIDEO.fps).toFixed(2)}s)`);
}

for (const musicScore of [buildCarpetLoomScore(), buildFireworkMountainKingScore(), buildRopeHarpScore()]) {
  if (!matches(musicScore.id, musicScore.slug)) continue;
  const audioDigest = writeWav(musicScore.slug, synthesizePieceWav(musicScore));
  results.push({ id: musicScore.id, frames: musicScore.totalFrames, audioDigest });
  console.log(`${musicScore.id}: ${musicScore.notes.length} notes; ${musicScore.totalFrames} frames (${musicScore.durationSec.toFixed(2)}s)`);
}

for (const hit of HIT_COMPOSITIONS) {
  if (!matches(hit.spec.id, hit.spec.slug)) continue;
  const audioDigest = writeWav(hit.spec.slug, synthesizeHitWav(hit.spec.slug));
  results.push({ id: hit.spec.id, seed: HIT_SEED, frames: hit.spec.totalFrames, channels: 2, sampleRate: 48000, audioDigest });
  console.log(`${hit.spec.id}: 48 kHz stereo audio synthesized; ${hit.spec.totalFrames} frames (${(hit.spec.totalFrames / VIDEO.fps).toFixed(2)}s)`);
}

for (const sp of SETPIECE_COMPOSITIONS) {
  if (!matches(sp.spec.id, sp.spec.slug)) continue;
  const trace = sp.simulate();
  const audio = sp.synthesizeAudio(trace);
  const audioDigest = writeWav(sp.spec.slug, audio.wav);
  results.push({
    id: sp.spec.id,
    seed: sp.spec.seed,
    frames: sp.spec.totalFrames,
    payoffFrame: sp.spec.payoffFrame,
    channels: 2,
    sampleRate: 48000,
    audioDigest,
  });
  console.log(`${sp.spec.id}: payoff=${(sp.spec.payoffFrame / VIDEO.fps).toFixed(2)}s; ${sp.spec.totalFrames} frames (${(sp.spec.totalFrames / VIDEO.fps).toFixed(2)}s); peak=${audio.peakDb.toFixed(2)}dBFS`);
}

for (const reel of CODE_REEL_COMPOSITIONS) {
  if (!matches(reel.spec.id, reel.spec.slug)) continue;
  const trace = reel.simulate();
  const audio = reel.synthesizeAudio(trace);
  const audioDigest = writeWav(reel.spec.slug, audio.wav);
  results.push({
    id: reel.spec.id,
    seed: reel.spec.seed,
    frames: reel.spec.totalFrames,
    payoffFrame: reel.spec.payoffFrame,
    channels: 2,
    sampleRate: 48000,
    audioDigest,
  });
  console.log(`${reel.spec.id}: payoff=${(reel.spec.payoffFrame / VIDEO.fps).toFixed(2)}s; ${reel.spec.totalFrames} frames (${(reel.spec.totalFrames / VIDEO.fps).toFixed(2)}s); peak=${audio.peakDb.toFixed(2)}dBFS`);
}

// RingEscapeNocturne (with the music) and RingEscapeNocturneNoMusic (the same clip, taps and chimes only)
// share one simulated run and differ only in their soundtrack file
const ring2WithMusic = matches("RingEscapeNocturne", "ring-escape-nocturne");
const ring2NoMusic = matches("RingEscapeNocturneNoMusic", "ring-escape-nocturne-no-music");
if (ring2WithMusic || ring2NoMusic) {
  const trace = simulateRings2();
  // the browser reads this run instead of re-simulating it (see TRACE_FILE in src/ring-escape-2/sim.ts)
  writeFileSync(new URL(`../public/generated/${RING2_TRACE_FILE}`, import.meta.url), ring2TraceToJson(trace));
  if (ring2WithMusic) {
    // the music is a committed 43 s excerpt of a public-domain recording (public/audio/ring-escape-2/)
    const musicPath = decodeRingEscape2Music();
    const audio = synthesizeRingEscape2Audio(trace, readPcm16Wav(new Uint8Array(readFileSync(musicPath))), RING2_SCENE_SECONDS);
    const audioDigest = writeWav("ring-escape-nocturne", audio.wav);
    results.push({ id: "RingEscapeNocturne", fps: RING2_FPS, frames: RING2_TOTAL_FRAMES, channels: 2, sampleRate: 48000, audioDigest });
    console.log(
      `RingEscapeNocturne: ${trace.escapes.length} escapes, ${trace.bounces.length} bounces; peak=${audio.peakDb.toFixed(2)}dBFS quiet=${audio.quietRmsDb.toFixed(1)}dB loud=${audio.loudRmsDb.toFixed(1)}dB`,
    );
  }
  if (ring2NoMusic) {
    // no recording at all (null music): the same bounce taps and escape chimes, for a song added inside the app
    const audio = synthesizeRingEscape2Audio(trace, null, RING2_SCENE_SECONDS);
    const audioDigest = writeWav("ring-escape-nocturne-no-music", audio.wav);
    results.push({ id: "RingEscapeNocturneNoMusic", fps: RING2_FPS, frames: RING2_TOTAL_FRAMES, channels: 2, sampleRate: 48000, audioDigest });
    console.log(
      `RingEscapeNocturneNoMusic: ${trace.escapes.length} escapes, ${trace.bounces.length} bounces, no music; peak=${audio.peakDb.toFixed(2)}dBFS rms=${audio.quietRmsDb.toFixed(1)}dB`,
    );
  }
}

if (onlyFilter) {
  console.log(`Generated ${results.length} filtered asset(s) matching "${onlyFilter}".`);
} else {
  writeFileSync(
    new URL("../public/generated/manifest.json", import.meta.url),
    JSON.stringify({ fps: VIDEO.fps, results }, null, 2) + "\n",
  );
  console.log("Generated audio and manifest for " + results.length + " compositions.");
}
