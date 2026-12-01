import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { simulateRings } from "../ring-escape-2/sim.ts";
import { encodeStereoPcm16WavBytes } from "../shared/wav.ts";
import { chordOf, detectCues, keyFromProfile } from "./cues.ts";
import { chromaOf, extractFeatures, trackBeats } from "./features.ts";
import { makeFixture } from "./fixture.ts";
import { findLook, hookText, LOOKS } from "./looks.ts";
import { ATTACK_SECONDS, envelopeTiming, loudnessOf, musicGain, pentaBase, pentaMidiIn, SR } from "./mix.ts";
import { cameraZoom, hudState, storyOf, SO_CLOSE_SECONDS, VIEW_RADIUS } from "./paint.ts";
import { monoOf, readWav, slicePcm } from "./pcm.ts";
import { decodePng, encodePng } from "./png.ts";
import { DEFAULT_TUNING, findPreset, licenceGate, PRESET_KEYS, PRESETS, presetForFile, presetProblems, SERIES_PRESETS } from "./presets.ts";
import { DEFAULT_RULES, escapeMoments, fieldForCues, nearestGap, scoreTake, V3_FIELD, type TakeCues } from "./search.ts";
import { runsOf, simulateField, traceFromJson, traceToJson, V2_FIELD, type Bounce, type Escape, type RingTrace } from "./sim.ts";
import { bestLag, parseArgs, parseTime, resolveMusic, takeCuesOf } from "../../scripts/ring-escape-3.ts";

const FPS = 30;
const SHORT = { minSeconds: 20, maxSeconds: 30, targetSeconds: 25 };

function noisePcm(seconds: number) {
  let s = 12345;
  const n = Math.round(seconds * SR);
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    left[i] = right[i] = ((s >>> 8) / 16777216 - 0.5) * 0.4;
  }
  return { left, right, sampleRate: SR };
}

// ---------------------------------------------------------------------------------------------------
// cue detection on synthetic tracks

test("cues: a soft ending (quiet part, build, climax, a final chord decaying to silence)", () => {
  const { pcm, truth } = makeFixture("soft");
  const { cues } = detectCues(monoOf(pcm), pcm.sampleRate, SHORT);
  assert.ok(Math.abs(cues.resolution.t - truth.resolution) <= 0.05, `resolution ${cues.resolution.t} vs ${truth.resolution}`);
  assert.ok(Math.abs(cues.lastChordEnd.t - truth.lastChordEnd) <= 0.15, `end ${cues.lastChordEnd.t} vs ${truth.lastChordEnd}`);
  assert.equal(cues.lastChordEnd.how, "decay");
  assert.ok(Math.abs(cues.build.start - truth.buildStart) <= 1.0, `build start ${cues.build.start} vs ${truth.buildStart}`);
  assert.ok(cues.build.peak > truth.buildStart && cues.build.peak < truth.resolution);
  assert.ok(cues.climax.t >= truth.climax[0] - 1 && cues.climax.t <= truth.climax[1] + 0.5, `climax ${cues.climax.t}`);
  assert.ok(cues.quietPassages.length >= 1 && cues.quietPassages[0].start < 1, "the quiet opening is found");
  assert.equal(cues.noiseAfter, null);
  // the excerpt ends on the end of the last chord and starts on an attack after a breath
  assert.equal(cues.excerpt.end, cues.lastChordEnd.t);
  assert.ok(cues.excerpt.seconds >= SHORT.minSeconds && cues.excerpt.seconds <= SHORT.maxSeconds);
  assert.equal(cues.key.name, "C major");
  assert.ok(cues.beats.length > 10 && cues.strongOnsets.length > 10);
});

test("cues: a loud, fast ending with a short ring-out and no quiet passage", () => {
  const { pcm, truth } = makeFixture("loud");
  const { cues } = detectCues(monoOf(pcm), pcm.sampleRate, SHORT);
  assert.ok(Math.abs(cues.resolution.t - truth.resolution) <= 0.05, `resolution ${cues.resolution.t} vs ${truth.resolution}`);
  assert.ok(Math.abs(cues.lastChordEnd.t - truth.lastChordEnd) <= 0.15, `end ${cues.lastChordEnd.t} vs ${truth.lastChordEnd}`);
  assert.ok(cues.lastChordEnd.t - cues.resolution.t < 2.5, "a short ring-out");
  assert.equal(cues.quietPassages.length, 0);
  assert.ok(cues.lively.length > 0, "loud and fast passages are found");
});

test("cues: applause after the last chord is left out", () => {
  const plain = makeFixture("soft");
  const { pcm, truth } = makeFixture("soft", { applause: true });
  const { cues } = detectCues(monoOf(pcm), pcm.sampleRate, SHORT);
  assert.ok(cues.noiseAfter !== null && Math.abs(cues.noiseAfter - (truth.applauseFrom ?? 0)) <= 0.5, `noise from ${cues.noiseAfter}`);
  assert.ok(Math.abs(cues.resolution.t - truth.resolution) <= 0.05);
  assert.ok(Math.abs(cues.lastChordEnd.t - plain.truth.lastChordEnd) <= 0.25, `end ${cues.lastChordEnd.t}`);
});

test("key: the final chord's root on a fine pitch-class analysis", () => {
  // an A minor triad of plucked tones
  const sr = 48000;
  const buf = new Float32Array(sr * 2);
  for (const m of [57, 60, 64, 69]) {
    const f = 440 * 2 ** ((m - 69) / 12);
    for (let i = 0; i < buf.length; i++) buf[i] += 0.1 * Math.exp(-i / sr) * (Math.sin((2 * Math.PI * f * i) / sr) + 0.3 * Math.sin((4 * Math.PI * f * i) / sr));
  }
  const ch = chordOf(chromaOf(buf, sr));
  assert.equal(ch.root, 9);
  assert.equal(ch.minor, true);
  // key profiles: a C major scale weighted to the tonic triad reads as C major
  const c = new Array(12).fill(0);
  for (const [pc, w] of [
    [0, 5],
    [2, 2],
    [4, 4],
    [5, 2],
    [7, 4],
    [9, 2],
    [11, 1],
  ]) c[pc] = w;
  assert.equal(keyFromProfile(c).name, "C major");
});

test("beats: a steady click track is tracked at its tempo", () => {
  const sr = 48000;
  const buf = new Float32Array(sr * 12);
  for (let k = 0; k < 24; k++) {
    const a = Math.round((0.5 + k * 0.5) * sr);
    for (let i = 0; i < 2400; i++) buf[a + i] += 0.5 * Math.exp(-i / 300) * Math.sin(i / 3);
  }
  const f = extractFeatures(buf, sr);
  const { beats, bpm } = trackBeats(f, 0, 12);
  assert.ok(Math.abs(bpm - 120) < 6, `bpm ${bpm}`);
  const clicks = Array.from({ length: 24 }, (_, k) => 0.5 + k * 0.5);
  const near = beats.filter((b) => nearestGap(clicks, b) <= 0.05).length;
  assert.ok(near >= beats.length * 0.8, `${near} of ${beats.length} beats on clicks`);
});

// ---------------------------------------------------------------------------------------------------
// the envelope (the owner's rule)

test("envelope: about 20 % inside, full within 12 ms of an escape, back over 0.6 s, full once nothing is left", () => {
  const env = { quietGain: DEFAULT_TUNING.quietGain, easeSeconds: DEFAULT_TUNING.easeSeconds, attackSeconds: ATTACK_SECONDS };
  assert.equal(env.quietGain, 0.2);
  assert.equal(env.easeSeconds, 0.6);
  const times = [1, 5, 5.3];
  assert.equal(musicGain(times, 0.5, env), 0.2);
  assert.ok(musicGain(times, 1 + ATTACK_SECONDS + 0.001, env) > 0.99);
  assert.ok(musicGain(times, 1.3, env) < 0.95 && musicGain(times, 1.3, env) > 0.2);
  assert.equal(musicGain(times, 1.61, env), 0.2);
  assert.ok(musicGain(times, 5.4, env) > musicGain([5], 5.4, env), "a run lets the music swell");
  assert.equal(musicGain(times, 7, env, 5.3), 1, "after the last ring the ball is inside nothing: full volume");
  // measured on a gain curve built from the rule
  const n = 8 * SR;
  const gain = new Float32Array(n);
  for (let i = 0; i < n; i++) gain[i] = musicGain([1, 4], i / SR, env);
  const et = envelopeTiming(gain, [1, 4], env);
  assert.ok(et.riseMs <= 12.5 && et.riseMs >= 11, `rise ${et.riseMs} ms`);
  assert.ok(Math.abs(et.easeMs - 600) < 10, `ease ${et.easeMs} ms`);
});

test("the 20 % level reads about 14 LU quieter, also on dense loud music", () => {
  const { pcm } = makeFixture("loud");
  const n = pcm.left.length;
  const quiet = { l: new Float32Array(n), r: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    quiet.l[i] = pcm.left[i] * 0.2;
    quiet.r[i] = pcm.right[i] * 0.2;
  }
  const diff = loudnessOf(pcm.left, pcm.right) - loudnessOf(quiet.l, quiet.r);
  assert.ok(Math.abs(diff - 13.98) < 0.05, `${diff} LU`);
});

test("event sounds sit in the detected key (major pentatonic, relative major for minor keys)", () => {
  assert.equal(pentaBase(3, "major"), 3);
  assert.equal(pentaBase(9, "minor"), 0);
  assert.equal(pentaMidiIn(0, 3), 63, "E-flat 4, as in version 2");
  for (let s = 0; s < 15; s++) assert.ok([0, 2, 4, 7, 9].includes((pentaMidiIn(s, 7) - 67 + 120) % 12));
});

// ---------------------------------------------------------------------------------------------------
// presets, looks and the licence gate

test("presets: every entry is valid; a preset holds labels, credit, look, licence and tuning only", () => {
  for (const p of PRESETS) {
    assert.deepEqual(presetProblems(p), [], p.name);
    for (const k of Object.keys(p)) assert.ok((PRESET_KEYS as readonly string[]).includes(k));
  }
  assert.equal(new Set(PRESETS.map((p) => p.name)).size, PRESETS.length);
  assert.equal(new Set(PRESETS.map((p) => p.outputName)).size, PRESETS.length);
  assert.deepEqual(presetProblems(presetForFile("Some Song (live).mp3")), []);
});

test("the bu-ask preset holds no audio, no path, no times and no lyrics: every cue comes from the supplied file", () => {
  const p = findPreset("bu-ask");
  assert.deepEqual(Object.keys(p).sort(), ["composer", "credit", "licence", "look", "name", "outputName", "title"]);
  assert.equal(p.title, "Bu Aşk");
  assert.equal(p.composer, "Gökhan Kırdar");
  assert.equal(p.credit, "Music: Gökhan Kırdar, Bu Aşk (licensed)");
  assert.equal(p.outputName, "ring-escape-bu-ask");
  assert.deepEqual(p.licence, { kind: "licence-file" });
  const text = JSON.stringify(p);
  assert.doesNotMatch(text, /\d/, "no number (no time, no offset) anywhere in the preset");
  assert.doesNotMatch(text, /[\\/]|\.(mp3|m4a|wav|flac|ogg|aac)/i, "no path or audio file");
});

test("the series: twelve pieces, each with its own look from the table", () => {
  assert.equal(SERIES_PRESETS.length, 12);
  assert.equal(LOOKS.length, 12);
  SERIES_PRESETS.forEach((name, i) => {
    const p = findPreset(name);
    const nn = String(i + 1).padStart(2, "0");
    assert.equal(p.outputName, `ring-escape-${nn}-${p.look}`);
    assert.equal(p.licence.kind, "licence-file", "the licence file is passed at render time");
  });
  assert.equal(findLook("emerald").rings, 4000);
  assert.equal(findLook("frost").rings, 2500);
  assert.equal(findLook("frost").sparkles, true);
  assert.equal(findLook("amber").spin, 1.3);
  assert.equal(findLook("blossom").spin, 0.8);
  assert.equal(hookText(4000), "can it escape all 4,000?");
  assert.match(findPreset("jingle-bells").credit, /Kevin MacLeod.*Attribution 4\.0/);
});

test("licence gate: private preview only unless the recording is pinned public domain or a licence is passed", () => {
  const bu = findPreset("bu-ask");
  assert.equal(licenceGate(bu, "0".repeat(40), null).full, false);
  assert.equal(licenceGate(bu, "0".repeat(40), "/x/LICENCE.pdf").full, true);
  const noc = findPreset("nocturne");
  assert.equal(noc.licence.kind, "public-domain");
  const sha1 = noc.licence.kind === "public-domain" ? noc.licence.sha1 : "";
  assert.equal(licenceGate(noc, sha1, null).full, true);
  assert.equal(licenceGate(noc, "f".repeat(40), null).full, false, "another recording of the nocturne is not covered");
  assert.equal(licenceGate(noc, "f".repeat(40), "/x/LICENCE.txt").full, true);
  assert.equal(licenceGate(findPreset("william-tell"), "0".repeat(40), null).full, false);
  // the nocturne's licence note is in the repository
  const note = readFileSync(new URL(`../../${noc.licence.kind === "public-domain" ? noc.licence.file : ""}`, import.meta.url), "utf8");
  assert.match(note, /PD-author\|\[https:\/\/musopen\.org\/ Musopen\]/);
  assert.match(note, new RegExp(sha1));
});

// ---------------------------------------------------------------------------------------------------
// physics, search and captions

test("the physics is version 2's: the same seed gives the same run bit for bit", () => {
  const a = simulateRings(32783, 1200);
  const b = simulateField(V2_FIELD, 32783, 1200);
  assert.equal(b.escapes.length, a.escapes.length);
  assert.equal(b.bounces.length, a.bounces.length);
  assert.deepEqual(Array.from(b.bx), Array.from(a.bx));
  assert.deepEqual(
    b.escapes.map((e) => e.t),
    a.escapes.map((e) => e.t),
  );
});

function fakeTrace(escapeTimes: number[], nRings = 3000, bounces: Bounce[] = [], frames = 1350): RingTrace {
  const escapes: Escape[] = escapeTimes.map((t, i) => ({ t, ring: i, angle: 0, r: 262 }));
  return {
    seed: 1,
    params: { ...V3_FIELD, nRings },
    phi: new Float64Array(nRings),
    omega: new Float64Array(nRings),
    bx: new Float64Array(frames + 1),
    by: new Float64Array(frames + 1),
    inner: new Int32Array(frames + 1),
    coll: new Float64Array(frames + 1),
    bounces,
    escapes,
  };
}

const CUES: TakeCues = { sceneSec: 44, buildStart: 25, buildPeak: 30, resolution: 38.11, targets: [2, 3, 38.11], lively: [{ start: 30, end: 39 }] };
const early = [1, 4, 7, 10, 13, 16, 19, 22];
const finalRun = (end: number, count: number, from: number) => Array.from({ length: count }, (_, i) => from + ((end - from) * i) / (count - 1));

test("the ending rule: the longest run comes last and its final escape is within one frame of the final chord", () => {
  const ok = scoreTake(fakeTrace([...early, ...finalRun(38.11, 200, 35)]), CUES);
  assert.ok(ok.ok, ok.why.join("; "));
  assert.ok(Math.abs(ok.hitError) <= 1 / FPS);
  const late = scoreTake(fakeTrace([...early, ...finalRun(38.11 + 2 / FPS, 200, 35)]), CUES);
  assert.equal(late.ok, false, "two frames late fails");
  const bigEarlier = scoreTake(fakeTrace([...early, ...finalRun(31, 300, 28), ...finalRun(38.11, 200, 35)]), CUES);
  assert.ok(bigEarlier.why.some((w) => w.includes("earlier run")), "an earlier, bigger run fails");
  const after = scoreTake(fakeTrace([...early, ...finalRun(38.11, 200, 35), 40]), CUES);
  assert.equal(after.ok, false, "an escape while the last chord rings fails");
  assert.equal(DEFAULT_RULES.hitFrames, 1);
});

test("timing score: escape moments on beats and strong onsets, within two frames", () => {
  const s = scoreTake(fakeTrace([2.04, 3.2, 7, 10, 13, 16, 19, 22, ...finalRun(38.11, 200, 35)]), CUES);
  // moments: 2.04 (on 2), 3.2 (off), 7..22 (off), 35 (off): 1 of 9
  assert.equal(s.moments, 9);
  assert.equal(s.beatHits, 1);
  assert.deepEqual(escapeMoments(fakeTrace([1, 1.1, 1.2, 2]).escapes), [1, 2]);
});

test("the field opens its channel for the build and is widest a few seconds before the final chord", () => {
  const f = fieldForCues(V3_FIELD, CUES);
  assert.ok(f.alignT > CUES.buildStart && f.alignT < CUES.resolution + 7);
  assert.ok(f.delta > 0 && f.delta < V2_FIELD.delta);
  // a long build does not open the channel mid-clip: at most 14.5 s before the final chord
  const long = fieldForCues(V3_FIELD, { ...CUES, buildStart: 5 });
  const open = long.alignT - V3_FIELD.gap / (2 * long.delta);
  assert.ok(Math.abs(open - (CUES.resolution - 14.5)) < 1e-9, `opens at ${open}`);
  // the nocturne's cues (build 14.07 s before its final chord) keep the field the search used
  const noc = fieldForCues(V3_FIELD, { sceneSec: 43.795, buildStart: 25.0433, buildPeak: 30.782, resolution: 38.11 });
  assert.ok(Math.abs(noc.alignT - (25.0433 - 1 + 38.11 + 7) / 2) < 1e-9);
});

test("captions: 'so close' only right after a real graze of the gap, the hook names the ring count, the end tells the truth", () => {
  const graze: Bounce = { t: 5, ring: 0, kind: "wall", nearMiss: true, missPx: 4, x: 100, y: 0 };
  const far: Bounce = { t: 12, ring: 0, kind: "wall", nearMiss: false, missPx: 60, x: 100, y: 0 };
  const tr = fakeTrace([1, 20, ...finalRun(38.11, 3000 - 2, 36)], 3000, [graze, far]);
  const story = storyOf(tr, 1314, FPS);
  const shown = (f: number) => hudState(tr, story, f).caption?.text;
  assert.equal(shown(Math.ceil(5 * FPS) + 3), "so close");
  assert.notEqual(shown(Math.ceil(12 * FPS) + 3), "so close");
  for (let f = 0; f <= 1314; f++) {
    if (shown(f) !== "so close") continue;
    const t = f / FPS;
    assert.ok(tr.bounces.some((b) => b.missPx <= 12 && t >= b.t && t <= b.t + SO_CLOSE_SECONDS + 1 / FPS), `frame ${f}`);
  }
  assert.equal(hudState(tr, story, 0).hook.text, "can it escape all 3,000?");
  assert.equal(shown(1314), "all 3,000 escaped");
  assert.match(hudState(tr, story, 1314).subCaption?.text ?? "", /^the last 2,998 in 2\.1 s$/);
  const left = fakeTrace([1, 20, ...finalRun(38.11, 100, 36)]);
  assert.equal(hudState(left, storyOf(left, 1314, FPS), 1314).caption?.text, "2,898 to go");
});

test("the camera pulls back to keep the innermost ring and the ball in view, and comes back once the field is empty", () => {
  // a burst that carries the ball and the innermost ring outward at 800 px/s, then breaks the last ring
  const frames = 300;
  const tr = fakeTrace([], 400, [], frames);
  for (let f = 0; f <= frames; f++) {
    const t = f / FPS;
    const out = t < 4 ? 0 : Math.min(1500, 800 * (t - 4));
    tr.bx[f] = 250 + out;
    tr.inner[f] = t < 4 ? 0 : t < 6 ? Math.floor((out / 7) % 400) : 400;
    tr.coll[f] = tr.inner[f] - (out + 12) / 7;
  }
  const zoom = cameraZoom(tr, frames);
  for (let f = 0; f <= frames; f++) {
    if (tr.inner[f] >= 400) continue;
    const need = Math.max(V3_FIELD.r0 + V3_FIELD.spacing * (tr.inner[f] - tr.coll[f]), Math.abs(tr.bx[f])) + 40;
    assert.ok(need / zoom[f] <= VIEW_RADIUS * 1.05, `frame ${f}: ${need.toFixed(0)} px at zoom ${zoom[f].toFixed(2)}`);
  }
  assert.ok(Math.abs(zoom[60] - 1) < 1e-6, "no zoom while everything is in view");
  assert.ok(zoom[frames] < zoom[175] * 0.6, "eases back in once the field is empty");
});

test("trace JSON round trip keeps every number (Infinity included)", () => {
  const tr = simulateField({ ...V3_FIELD, nRings: 400 }, 5, 90);
  tr.bounces.push({ t: 1, ring: 3, kind: "wall", nearMiss: true, missPx: Infinity, x: 1, y: 2 });
  const back = traceFromJson(traceToJson(tr));
  assert.deepEqual(Array.from(back.bx), Array.from(tr.bx));
  assert.deepEqual(back.escapes, tr.escapes);
  assert.equal(back.bounces[back.bounces.length - 1].missPx, Infinity);
  assert.deepEqual(back.params, tr.params);
  assert.equal(runsOf(back.escapes, 0.3).length, runsOf(tr.escapes, 0.3).length);
});

// ---------------------------------------------------------------------------------------------------
// the command

test("command: options, times, a music folder with one file, scene cues and the sync measurement", () => {
  assert.equal(parseTime("2:46.6"), 166.6);
  assert.equal(parseTime("12.5"), 12.5);
  const a = parseArgs(["--music", "/x/song.mp3", "--preset", "bu-ask", "--no-render", "--preview-width=480"]);
  assert.equal(a.preset, "bu-ask");
  assert.equal(a.render, false);
  assert.equal(a.previewWidth, 480);
  assert.equal(a.licence, null);
  assert.throws(() => parseArgs(["--music", "x", "--frobnicate", "1"]));
  assert.throws(() => parseArgs(["--preset", "nocturne"]), /--music/);
  const dir = mkdtempSync(join(tmpdir(), "ring3-"));
  try {
    writeFileSync(join(dir, "README.txt"), "x");
    assert.throws(() => resolveMusic(dir), /exactly one audio file/);
    writeFileSync(join(dir, "Bu Ask.m4a"), "x");
    assert.equal(resolveMusic(dir), join(dir, "Bu Ask.m4a"));
    mkdirSync(join(dir, "sub"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  // scene cues are relative to the excerpt start
  const { pcm } = makeFixture("soft");
  const { cues } = detectCues(monoOf(pcm), pcm.sampleRate, SHORT);
  const take = takeCuesOf(cues);
  assert.ok(Math.abs(take.resolution - (cues.resolution.t - cues.excerpt.start)) < 1e-9);
  assert.ok((take.targets ?? []).every((t) => t >= 0 && t <= take.sceneSec));
  // a copy delayed by 2,048 samples (Remotion's AAC priming) is measured as 2,048 samples late, on noise
  // and on a decaying tone (where an unnormalised correlation would pick the louder, earlier part)
  for (const x of [noisePcm(6), slicePcm(pcm, 0, 6)]) {
    const delayed = { left: new Float32Array(x.left.length), right: new Float32Array(x.left.length), sampleRate: SR };
    for (let i = 2048; i < x.left.length; i++) {
      delayed.left[i] = x.left[i - 2048];
      delayed.right[i] = x.right[i - 2048];
    }
    assert.equal(bestLag(delayed, x, 3, 0.5, 2400).lag, 2048);
    assert.equal(bestLag(x, x, 3, 0.5, 2400).lag, 0);
  }
  const x = slicePcm(pcm, 0, 6);
  // 16-bit WAV round trip of the fixture (what the command decodes into)
  const wav = readWav(encodeStereoPcm16WavBytes(x.left, x.right, SR));
  assert.equal(wav.left.length, x.left.length);
});

test("PNG: a frame written by the encoder reads back pixel for pixel (the contact sheet path)", () => {
  const width = 37;
  const height = 21;
  const data = Buffer.alloc(width * height * 3);
  for (let i = 0; i < data.length; i++) data[i] = (i * 37 + (i >> 5)) & 255;
  const back = decodePng(encodePng({ width, height, data }));
  assert.equal(back.width, width);
  assert.equal(back.height, height);
  assert.ok(back.data.equals(data));
});

test("RingEscape3 is registered with its length taken from the render command's props", () => {
  const root = readFileSync(new URL("../Root.tsx", import.meta.url), "utf8");
  assert.ok(root.includes("id={RING_ESCAPE_3_ID}") && root.includes("calculateMetadata={ringEscape3Metadata}"));
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { scripts: Record<string, string> };
  assert.match(pkg.scripts["ring-escape:render"], /scripts\/ring-escape-3\.ts/);
});
