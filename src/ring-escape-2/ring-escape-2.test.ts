import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import test from "node:test";
import {
  addEventSounds,
  bounceMidi,
  chimeMidi,
  EASE_SECONDS,
  limitPeaks,
  MIX_CEILING_DB,
  musicGainAt,
  QUIET_GAIN,
  SR,
  synthesizeRingEscape2Audio,
} from "./audio.ts";
import { MUSIC, MUSIC_EXCERPT_OPUS, readPcm16Wav } from "./music.ts";
import {
  hudState,
  LINING_UP_MIN_SECONDS,
  LINING_UP_OFFSET,
  MIN_UI_FONT_PX,
  runCaptionAt,
  storyOf,
  STREAK_BUDGET,
  streaksPerRing,
  STREAKS_PER_RING_MAX,
} from "./paint.ts";
import {
  BALL_R,
  BALL_SPEED,
  END_CARD_FRAMES,
  GAP,
  N_RINGS,
  RING_FPS,
  RING_SEED,
  SCENE_FRAMES,
  SCENE_SECONDS,
  TOTAL_FRAMES,
  escapeRuns,
  gapAngle,
  ringRadiusAt,
  ringsLeftAt,
  simulateRings,
  traceFromJson,
  traceToJson,
  wrapAngle,
} from "./sim.ts";
import { RING_ESCAPE_2_ID, RING_ESCAPE_2_NO_MUSIC_ID, RING_ESCAPE_2_NO_MUSIC_SLUG, RING_ESCAPE_2_SLUG } from "./RingEscape2Shell.tsx";
import { BIG_RUN_WINDOW, scoreTrace } from "../../scripts/ring-escape-2-search.ts";
import { encodeStereoPcm16WavBytes } from "../shared/wav.ts";

const trace = simulateRings();

test("timing: 30 fps, 40 s scene plus the 3 s end card", () => {
  assert.equal(RING_FPS, 30);
  assert.equal(SCENE_FRAMES, 1200);
  assert.equal(END_CARD_FRAMES, 90);
  assert.equal(TOTAL_FRAMES, 1290);
  assert.ok(TOTAL_FRAMES / RING_FPS >= 35 && TOTAL_FRAMES / RING_FPS <= 45);
});

test("the simulation is deterministic for the chosen seed", () => {
  const again = simulateRings(RING_SEED);
  assert.equal(again.escapes.length, trace.escapes.length);
  assert.equal(again.bounces.length, trace.bounces.length);
  assert.deepEqual(Array.from(again.bx.slice(0, 60)), Array.from(trace.bx.slice(0, 60)));
  assert.equal(again.by[SCENE_FRAMES], trace.by[SCENE_FRAMES]);
});

test("the ball stays inside the innermost unbroken ring and never overlaps an arc", () => {
  for (let f = 0; f <= SCENE_FRAMES; f++) {
    const r = Math.hypot(trace.bx[f], trace.by[f]);
    const k = trace.inner[f];
    const c = trace.coll[f];
    assert.ok(r <= ringRadiusAt(k, c) + 1e-9, `frame ${f}: r=${r} outside ring ${k}`);
    const t = f / RING_FPS;
    for (let j = k; j < N_RINGS && ringRadiusAt(j, c) < r + BALL_R - 0.05; j++) {
      const da = Math.abs(wrapAngle(Math.atan2(trace.by[f], trace.bx[f]) - gapAngle(trace, j, t)));
      assert.ok(da <= GAP / 2 + 1e-6, `frame ${f}: ball overlaps the arc of ring ${j}`);
    }
  }
});

test("escapes happen in order, one ring at a time, only through that ring's gap", () => {
  let prevT = 0;
  trace.escapes.forEach((e, i) => {
    assert.equal(e.ring, i);
    assert.ok(e.t >= prevT);
    prevT = e.t;
    const da = Math.abs(wrapAngle(e.angle - gapAngle(trace, e.ring, e.t)));
    assert.ok(da <= GAP / 2 + 1e-6, `escape ${i} not through the gap (da=${da})`);
  });
  assert.equal(ringsLeftAt(trace, 0), N_RINGS);
  assert.equal(ringsLeftAt(trace, SCENE_SECONDS), N_RINGS - trace.escapes.length);
});

test("the seed passes every rule of the search, and the biggest run lands on the music's climax", () => {
  const s = scoreTrace(trace);
  assert.ok(s.ok, JSON.stringify(s));
  const big = escapeRuns(trace.escapes).reduce((a, b) => (b.count > a.count ? b : a));
  assert.ok(big.start >= BIG_RUN_WINDOW[0] && big.start <= BIG_RUN_WINDOW[1]);
  // the loudest moment of the excerpt (214.0 s into the recording) falls inside the biggest run
  assert.ok(big.start <= MUSIC.climaxSeconds && MUSIC.climaxSeconds <= big.end, `${big.start}-${big.end}`);
  assert.equal(MUSIC.offsetSeconds + MUSIC.climaxSeconds, 214);
  assert.ok(BALL_SPEED > 0);
});

test("run captions count only escapes that have happened, and never read 0.0 s", () => {
  const story = storyOf(trace);
  const big = story.biggest;
  assert.equal(runCaptionAt(trace, story, big.start - 0.01), null);
  for (let f = 0; f <= SCENE_FRAMES; f++) {
    const t = f / RING_FPS;
    const c = runCaptionAt(trace, story, t);
    if (!c) continue;
    assert.doesNotMatch(c.text, / 0\.0 s/);
    const m = /^([\d,]+) /.exec(c.text);
    assert.ok(m, c.text);
    const shown = Number(m[1].replace(/,/g, ""));
    const happened = trace.escapes.filter((e) => e.t <= t).length;
    assert.ok(shown <= happened, `frame ${f}: "${c.text}" but only ${happened} escapes so far`);
  }
  const after = runCaptionAt(trace, story, big.end + 0.1);
  assert.equal(after?.text, `${big.count} rings in ${(big.end - big.start).toFixed(1)} s`);
  // while the biggest run goes on, its own live count is shown (not an older run's)
  for (let t = big.start + 0.1; t < big.end; t += 1 / RING_FPS) {
    const inRun = trace.escapes.filter((e) => e.t >= big.start && e.t <= t).length;
    assert.equal(runCaptionAt(trace, story, t)?.text, `${inRun} in a row`, `t=${t.toFixed(2)}`);
    assert.equal(hudState(trace, story, Math.round(t * RING_FPS)).caption?.text.endsWith("in a row"), true);
  }
});

test("'the gaps are lining up' is true whenever it shows, and never flickers", () => {
  const story = storyOf(trace);
  let shown = 0;
  let stretch = 0;
  for (let f = 0; f <= SCENE_FRAMES + 1; f++) {
    const on = f <= SCENE_FRAMES && hudState(trace, story, f).caption?.text === "the gaps are lining up";
    if (on) {
      const t = f / RING_FPS;
      const k = trace.inner[f];
      assert.ok(Math.abs(wrapAngle(gapAngle(trace, k + 1, t) - gapAngle(trace, k, t))) < LINING_UP_OFFSET, `frame ${f}`);
      shown++;
      stretch++;
    } else {
      if (stretch > 0) assert.ok(stretch >= LINING_UP_MIN_SECONDS * RING_FPS, `a ${stretch}-frame flicker before frame ${f}`);
      stretch = 0;
    }
  }
  assert.ok(shown > 0);
});

test("break streaks share one budget however many rings broke", () => {
  assert.equal(streaksPerRing(0), 0);
  assert.equal(streaksPerRing(1), STREAKS_PER_RING_MAX);
  for (const n of [1, 5, 46, 200, 1000]) {
    assert.ok(streaksPerRing(n) >= 3);
    assert.ok(n < 400 ? streaksPerRing(n) * n <= STREAK_BUDGET * 1.2 : streaksPerRing(n) === 3);
  }
});

test("sounds stay soft and in the key of the piece: taps E-flat 4 to C 6, chimes E-flat 5 to G 6", () => {
  for (const b of trace.bounces) {
    const m = bounceMidi(b.x, b.y, b.kind);
    assert.ok(m >= 63 && m <= 84, `tap ${m}`);
  }
  for (let s = 0; s < 200; s++) {
    const m = chimeMidi(s);
    assert.ok(m >= 75 && m <= 91, `chime ${m}`);
    assert.ok([0, 2, 4, 7, 9].includes((m - 63) % 12), `chime ${m} is not in the E-flat pentatonic`);
  }
});

test("the look-ahead limiter holds peaks at the ceiling and leaves quiet audio alone", () => {
  const n = 48000;
  const loud = { left: new Float32Array(n), right: new Float32Array(n) };
  for (let i = 0; i < n; i++) loud.left[i] = loud.right[i] = (i % 4000 === 2000 ? 1.4 : 0.2) * Math.sin(i / 7);
  const reduced = limitPeaks(loud, MIX_CEILING_DB);
  assert.ok(reduced > 0);
  const ceiling = 10 ** (MIX_CEILING_DB / 20);
  for (let i = 0; i < n; i++) assert.ok(Math.abs(loud.left[i]) <= ceiling + 1e-6, `sample ${i}: ${loud.left[i]}`);
  const quiet = { left: new Float32Array(n).fill(0.3), right: new Float32Array(n).fill(-0.3) };
  assert.equal(limitPeaks(quiet, MIX_CEILING_DB), 0);
  assert.ok(quiet.left.every((v) => v === Math.fround(0.3)));
});

test("the music is a committed public-domain excerpt with its licence beside it", () => {
  const opus = new URL(`../../public/${MUSIC_EXCERPT_OPUS}`, import.meta.url);
  assert.ok(existsSync(opus));
  assert.ok(statSync(opus).size < 1_500_000, "keep the committed excerpt small");
  const licence = readFileSync(new URL("LICENCE.md", opus), "utf8");
  assert.match(licence, /PD-author\|\[https:\/\/musopen\.org\/ Musopen\]/);
  assert.match(licence, new RegExp(MUSIC.sha1));
  assert.equal(MUSIC.offsetSeconds, 185);
  assert.equal(MUSIC.offsetSeconds + MUSIC.excerptSeconds, 228);
  assert.equal(MUSIC.excerptSeconds, TOTAL_FRAMES / RING_FPS);
});

test("HUD shows the true count and readable text", () => {
  const story = storyOf(trace);
  for (const f of [0, 30, 360, 700, 845, 860, 1000, SCENE_FRAMES]) {
    const h = hudState(trace, story, f);
    assert.equal(h.left, ringsLeftAt(trace, f / RING_FPS));
    assert.equal(h.counter.text, String(h.left));
    for (const t of [h.hook, h.counter, h.caption]) {
      if (t) assert.ok(t.size >= MIN_UI_FONT_PX, `${t.text} is ${t.size}px`);
    }
  }
  assert.equal(hudState(trace, story, 0).hook.text, "can it escape all 3,000?");
  assert.match(hudState(trace, story, SCENE_FRAMES).caption?.text ?? "", /to go$/);
});

test("volume rule: 20 % inside, full at an escape, back to 20 % after 0.6 s", () => {
  const times = [1, 5, 5.3];
  assert.equal(QUIET_GAIN, 0.2);
  assert.equal(EASE_SECONDS, 0.6);
  assert.equal(musicGainAt(times, 0.5), QUIET_GAIN);
  assert.ok(Math.abs(musicGainAt(times, 1.02) - 1) < 0.01);
  assert.ok(musicGainAt(times, 1.3) < 0.95 && musicGainAt(times, 1.3) > QUIET_GAIN);
  assert.equal(musicGainAt(times, 1 + EASE_SECONDS + 0.01), QUIET_GAIN);
  assert.ok(musicGainAt(times, 5.32) > 0.95);
  assert.ok(musicGainAt(times, 5.4) > musicGainAt([5], 5.4));
});

test("the mix follows the rule on a test tone and stays under -1.5 dBFS", () => {
  const n = Math.round((TOTAL_FRAMES / RING_FPS) * 48000);
  const l = new Float32Array(n);
  for (let i = 0; i < n; i++) l[i] = 0.3 * Math.sin((2 * Math.PI * 220 * i) / 48000);
  const music = readPcm16Wav(encodeStereoPcm16WavBytes(l, l, 48000));
  assert.equal(music.left.length, n);
  const quiet = { ...trace, bounces: [], escapes: [] };
  const a = synthesizeRingEscape2Audio(quiet, music, SCENE_SECONDS);
  assert.equal(a.wav.length, 44 + n * 4);
  assert.ok(a.peakDb <= MIX_CEILING_DB + 0.01);
  const b = synthesizeRingEscape2Audio(trace, music, SCENE_SECONDS);
  // escapes lift the music by about 14 dB (20 % -> 100 %)
  assert.ok(b.loudRmsDb - b.quietRmsDb > 10, `${b.loudRmsDb} vs ${b.quietRmsDb}`);
});

test("no music: the bed keeps every bounce tap and escape chime and carries nothing else", () => {
  const n = Math.round((TOTAL_FRAMES / RING_FPS) * SR);
  // a loud tone stands in for the recording: it must be audible in the full mix and absent from the bed
  const l = new Float32Array(n);
  for (let i = 0; i < n; i++) l[i] = 0.3 * Math.sin((2 * Math.PI * 220 * i) / SR);
  const tone = readPcm16Wav(encodeStereoPcm16WavBytes(l, l, SR));
  const full = readPcm16Wav(synthesizeRingEscape2Audio(trace, tone, SCENE_SECONDS).wav);

  const bedMix = synthesizeRingEscape2Audio(trace, null, SCENE_SECONDS);
  assert.equal(bedMix.wav.length, 44 + n * 4, "same length and format as the full mix");
  const bed = readPcm16Wav(bedMix.wav);
  assert.equal(bed.sampleRate, SR);
  assert.ok(bedMix.peakDb < MIX_CEILING_DB && bedMix.peakDb > -60, `peak ${bedMix.peakDb} dBFS`);
  assert.equal(bedMix.maxLimitDb, 0, "the soft sounds never reach the limiter");

  // exactly the taps and chimes as the mix makes them (to the 16-bit rounding), no gain, no music
  const events = { left: new Float32Array(n), right: new Float32Array(n) };
  addEventSounds(events, trace, SCENE_SECONDS);
  let worst = 0;
  for (let i = 0; i < n; i++) worst = Math.max(worst, Math.abs(bed.left[i] - events.left[i]), Math.abs(bed.right[i] - events.right[i]));
  assert.ok(worst < 2 / 32768, `the bed differs from the event sounds by ${worst}`);

  // ...and music gain zero is the same thing as a recording of silence
  const silence = { left: new Float32Array(n), right: new Float32Array(n), sampleRate: SR };
  assert.deepEqual(synthesizeRingEscape2Audio(trace, silence, SCENE_SECONDS).wav, bedMix.wav);

  // the sounds really are there: every bounce and the first chime of every run lifts the signal at once
  const peakAfter = (t: number, seconds: number) => {
    const from = Math.round(t * SR);
    let p = 0;
    for (let i = from; i < from + Math.round(seconds * SR); i++) p = Math.max(p, Math.abs(bed.left[i]), Math.abs(bed.right[i]));
    return p;
  };
  const bounces = trace.bounces.filter((b) => b.t < SCENE_SECONDS);
  assert.ok(bounces.length > 0);
  for (const b of bounces) assert.ok(peakAfter(b.t, 0.01) > 0.01, `bounce at ${b.t.toFixed(2)} s is silent`);
  const runs = escapeRuns(trace.escapes);
  assert.ok(runs.length > 1);
  for (const r of runs) assert.ok(peakAfter(r.start, 0.01) > 0.01, `chime at ${r.start.toFixed(2)} s is silent`);

  // nothing rings except after a bounce (0.35 s) or an escape (0.9 s); there the recording would be heard
  const rings = new Uint8Array(n);
  const mark = (t: number, seconds: number) => rings.fill(1, Math.round(t * SR), Math.min(n, Math.round((t + seconds) * SR) + 1));
  for (const b of bounces) mark(b.t, 0.35);
  for (const e of trace.escapes) mark(e.t, 0.9);
  let quiet = 0;
  let stray = 0;
  let toneHeard = 0;
  for (let i = 0; i < n; i++) {
    if (rings[i]) continue;
    quiet++;
    if (bed.left[i] !== 0 || bed.right[i] !== 0) stray++;
    if (Math.abs(full.left[i]) > 0.01) toneHeard++;
  }
  assert.ok(quiet > n / 4, "the clip has quiet stretches between its sounds");
  assert.equal(stray, 0, `${stray} samples sound where no tap or chime rings`);
  assert.ok(toneHeard > quiet / 2, "the full mix carries the recording where the bed is silent");
});

test("RingEscapeNocturneNoMusic is the same clip under its own id, with its own soundtrack file", () => {
  assert.equal(RING_ESCAPE_2_ID, "RingEscapeNocturne");
  assert.equal(RING_ESCAPE_2_NO_MUSIC_ID, "RingEscapeNocturneNoMusic");
  assert.equal(RING_ESCAPE_2_NO_MUSIC_SLUG, `${RING_ESCAPE_2_SLUG}-no-music`);
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  // registered next to the original with the same frame size and length, differing only in the audio prop
  const root = read("../Root.tsx");
  assert.ok(root.includes("id={RING_ESCAPE_2_ID}") && root.includes("id={RING_ESCAPE_2_NO_MUSIC_ID}"));
  assert.ok(root.includes("defaultProps={{ audioSlug: RING_ESCAPE_2_NO_MUSIC_SLUG }}"));
  assert.equal(root.split("durationInFrames={RING2_TOTAL_FRAMES}").length - 1, 2);
  // pnpm assets writes the file the shell asks for, from the same simulated run
  const assets = read("../../scripts/generate-assets.ts");
  assert.ok(assets.includes(`writeWav("${RING_ESCAPE_2_NO_MUSIC_SLUG}"`));
  assert.ok(assets.includes(`id: "${RING_ESCAPE_2_NO_MUSIC_ID}"`));
});

test("trace JSON round trip is exact", () => {
  const back = traceFromJson(traceToJson(trace));
  assert.deepEqual(Array.from(back.bx), Array.from(trace.bx));
  assert.deepEqual(back.escapes, trace.escapes);
  assert.deepEqual(Array.from(back.coll), Array.from(trace.coll));
});
