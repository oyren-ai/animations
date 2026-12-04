import assert from "node:assert/strict";
import test from "node:test";
import { createMockCanvas } from "../hits/mockCanvas.ts";
import {
  CARD_START_FRAME,
  END_CARD_FRAMES,
  FAST_END_FRAME,
  HYPER_END_FRAME,
  INTRO_FRAMES,
  MIN_TEXT_PX,
  MONTY_FPS,
  MONTY_GAMES,
  MONTY_ID,
  MONTY_LAYOUT,
  MONTY_SEED,
  MONTY_SLUG,
  MONTY_SR,
  RAPID_END_FRAME,
  SCENE_FRAMES,
  SLOW_END_FRAME,
  TOTAL_FRAMES,
  TURBO_END_FRAME,
  formatInt,
  formatPct,
  frameViewAt,
  getMontyHallTrace,
  paintMontyHall,
  readGame,
  simulateMontyHall,
  synthesizeMontyHallAudio,
} from "./index.ts";

test("simulation: 10,000 seeded games strictly obey Monty Hall rules and determinism", () => {
  const a = simulateMontyHall(MONTY_SEED, MONTY_GAMES);
  const b = simulateMontyHall(MONTY_SEED, MONTY_GAMES);
  assert.deepEqual(a.car, b.car);
  assert.deepEqual(a.pick, b.pick);
  assert.deepEqual(a.host, b.host);
  assert.deepEqual(a.switched, b.switched);
  assert.deepEqual(a.stayWon, b.stayWon);

  let stayCount = 0;
  let switchCount = 0;
  for (let i = 0; i < MONTY_GAMES; i++) {
    const g = readGame(a, i);
    assert.ok(g.car >= 0 && g.car <= 2);
    assert.ok(g.pick >= 0 && g.pick <= 2);
    assert.ok(g.host >= 0 && g.host <= 2);
    assert.ok(g.switched >= 0 && g.switched <= 2);
    assert.notEqual(g.host, g.car, `host opened car on game ${i}`);
    assert.notEqual(g.host, g.pick, `host opened player pick on game ${i}`);
    assert.notEqual(g.switched, g.pick, `switch stayed on pick on game ${i}`);
    assert.notEqual(g.switched, g.host, `switch chose host goat door on game ${i}`);
    assert.equal(g.pick + g.host + g.switched, 3, `doors must partition {0,1,2} on game ${i}`);
    assert.equal(g.stayWon, g.pick === g.car);
    assert.equal(g.switchWon, g.switched === g.car);
    assert.notEqual(g.stayWon, g.switchWon);

    if (g.stayWon) stayCount++;
    else switchCount++;
    assert.equal(a.cumStayWins[i + 1], stayCount);
    assert.equal(a.cumSwitchWins[i + 1], switchCount);
  }

  assert.equal(a.finalStayWins, stayCount);
  assert.equal(a.finalSwitchWins, switchCount);
  assert.equal(stayCount + switchCount, MONTY_GAMES);

  // Statistical sanity: within 3 standard deviations of 1/3 and 2/3 (sigma ≈ 47.14)
  assert.ok(Math.abs(stayCount - MONTY_GAMES / 3) < 150, `stayCount=${stayCount}`);
  assert.ok(Math.abs(switchCount - (MONTY_GAMES * 2) / 3) < 150, `switchCount=${switchCount}`);

  // Exact reproducible counts for seed 10,000
  assert.equal(a.finalStayWins, 3344);
  assert.equal(a.finalSwitchWins, 6656);
});

test("timeline: 30 fps, 38.0 s including 3 s end card, monotonic true counts across all speed tiers", () => {
  const trace = getMontyHallTrace();
  assert.equal(MONTY_ID, "MontyHall10000");
  assert.equal(MONTY_SLUG, "monty-hall-10000");
  assert.equal(MONTY_FPS, 30);
  assert.equal(END_CARD_FRAMES, 90);
  assert.equal(TOTAL_FRAMES, 1140);
  const secs = trace.totalFrames / MONTY_FPS;
  assert.ok(secs >= 30 && secs <= 45, `duration=${secs}s`);

  let prevGames = 0;
  const seenTiers = new Set<string>();
  for (let f = 0; f < SCENE_FRAMES; f++) {
    const v = frameViewAt(trace, f);
    seenTiers.add(v.tier);
    assert.ok(v.completedGames >= prevGames, `completedGames went backwards at frame ${f}`);
    assert.equal(v.stayWins, trace.cumStayWins[v.completedGames]);
    assert.equal(v.switchWins, trace.cumSwitchWins[v.completedGames]);
    assert.equal(v.stayWins + v.switchWins, v.completedGames);
    assert.ok(v.speedLabel.length > 0, `missing speed label on frame ${f}`);
    prevGames = v.completedGames;
  }

  assert.equal(frameViewAt(trace, 0).completedGames, 0);
  assert.equal(frameViewAt(trace, HYPER_END_FRAME - 1).completedGames, MONTY_GAMES);
  assert.equal(frameViewAt(trace, SCENE_FRAMES - 1).completedGames, MONTY_GAMES);
  assert.deepEqual(
    [...seenTiers].sort(),
    ["done", "fast", "hyper", "intro", "rapid", "slow", "turbo"],
  );
});

test("slow games open host door first, then fork Stay vs Switch, then reveal Car and increment counts", () => {
  const trace = getMontyHallTrace();
  const s0 = trace.slowSchedule[0];
  const g0 = readGame(trace, 0);

  const vPick = frameViewAt(trace, s0.pickFrame + 2);
  assert.equal(vPick.step, "pick");
  assert.deepEqual(vPick.doorOpen, [0, 0, 0]);
  assert.equal(vPick.completedGames, 0);

  const vHost = frameViewAt(trace, s0.hostFrame + 14);
  assert.equal(vHost.step, "host");
  assert.ok(vHost.doorOpen[g0.host] > 0.8);
  assert.equal(vHost.doorOpen[g0.pick], 0);
  assert.equal(vHost.doorOpen[g0.switched], 0);

  const vFork = frameViewAt(trace, s0.forkFrame + 12);
  assert.equal(vFork.step, "fork");
  assert.ok(vFork.switchArcProgress > 0.7);
  assert.equal(vFork.completedGames, 0);

  const vReveal = frameViewAt(trace, s0.countFrame + 4);
  assert.equal(vReveal.step, "reveal");
  assert.ok(vReveal.doorOpen[g0.pick] > 0.8);
  assert.ok(vReveal.doorOpen[g0.switched] > 0.8);
  assert.equal(vReveal.completedGames, 1);
});

test("painter: frame-0 hook, visible speed labels, exact true numbers, final punchline, all text >= 30 px inside safe zone", () => {
  const trace = getMontyHallTrace();
  const s0 = trace.slowSchedule[0];
  const sampleFrames = [
    0,
    INTRO_FRAMES + 4,
    s0.hostFrame + 10,
    s0.forkFrame + 10,
    s0.countFrame + 4,
    SLOW_END_FRAME + 9,
    FAST_END_FRAME + 15,
    RAPID_END_FRAME + 45,
    TURBO_END_FRAME + 75,
    HYPER_END_FRAME + 10,
    CARD_START_FRAME + 80,
    SCENE_FRAMES - 1,
  ];

  for (const f of sampleFrames) {
    const mock = createMockCanvas();
    paintMontyHall(mock.ctx, trace, f);
    assert.ok(mock.texts.length >= 10, `frame ${f} rendered too little text`);
    const allText = mock.texts.map((t) => t.text).join(" ");

    // Hook text stays visible from frame 0 through the final frame
    assert.match(allText, /Should you/);
    assert.match(allText, /switch doors\?/);
    assert.match(allText, /We played/);
    assert.match(allText, /10,000 times\./);

    for (const t of mock.texts) {
      const px = Number(/(\d+(?:\.\d+)?)px/.exec(t.font)?.[1] ?? 0);
      assert.ok(px >= MIN_TEXT_PX, `"${t.text}" font ${px}px < ${MIN_TEXT_PX}px on frame ${f}`);
      assert.ok(
        t.y > MONTY_LAYOUT.safeTop && t.y < MONTY_LAYOUT.safeBottom,
        `"${t.text}" y=${t.y} outside safe band (${MONTY_LAYOUT.safeTop}..${MONTY_LAYOUT.safeBottom}) on frame ${f}`,
      );
    }

    if (f < CARD_START_FRAME) {
      const view = frameViewAt(trace, f);
      assert.ok(allText.includes(view.speedLabel), `frame ${f} missing speed label "${view.speedLabel}"`);
      assert.ok(allText.includes(formatInt(view.completedGames)), `frame ${f} missing completed count`);
      const swLabel = view.switchWins === 1 ? "1 win" : `${formatInt(view.switchWins)} wins`;
      const stLabel = view.stayWins === 1 ? "1 win" : `${formatInt(view.stayWins)} wins`;
      assert.ok(allText.includes(swLabel), `frame ${f} missing exact switch wins "${swLabel}"`);
      assert.ok(allText.includes(stLabel), `frame ${f} missing exact stay wins "${stLabel}"`);
    }

    if (f >= CARD_START_FRAME + 80) {
      assert.ok(allText.includes(formatPct(trace.finalSwitchWins, trace.totalGames, 2)));
      assert.ok(allText.includes(formatPct(trace.finalStayWins, trace.totalGames, 2)));
      assert.ok(allText.includes(`${formatInt(trace.finalSwitchWins)} wins`));
      assert.ok(allText.includes(`${formatInt(trace.finalStayWins)} wins`));
      assert.match(allText, /Still think it is/);
      assert.match(allText, /50\/50\?/);
    }
  }
});

test("audio: deterministic 48 kHz stereo PCM16 WAV matching clip duration with safe headroom", () => {
  const trace = getMontyHallTrace();
  const a = synthesizeMontyHallAudio(trace);
  const b = synthesizeMontyHallAudio(trace);
  assert.deepEqual(a.wav, b.wav, "WAV synthesis must be bit-identical across runs");
  assert.equal(Buffer.from(a.wav.subarray(0, 4)).toString("ascii"), "RIFF");

  const dataBytes = a.wav.length - 44;
  const seconds = dataBytes / 4 / MONTY_SR;
  assert.ok(Math.abs(seconds - trace.totalFrames / MONTY_FPS) < 0.01, `wav=${seconds}s`);
  assert.ok(a.peakDb < -1.5, `peak=${a.peakDb.toFixed(2)} dBFS exceeds -1.5 dBFS ceiling`);
  assert.ok(a.rmsDb > -34 && a.rmsDb < -10, `rms=${a.rmsDb.toFixed(2)} dBFS outside pleasant range`);
});
