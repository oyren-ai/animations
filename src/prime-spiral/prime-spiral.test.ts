import assert from "node:assert/strict";
import test from "node:test";
import { createMockCanvas } from "../hits/mockCanvas.ts";
import { buildAudioEvents, synthesizePrimeSpiralAudio, TICK_MAX_RATE } from "./audio.ts";
import { hudState, MIN_UI_FONT_PX, paintPrimeSpiral } from "./paint.ts";
import {
  BEATS,
  countAt,
  END_CARD_FRAMES,
  N_MAX,
  PRIME_FPS,
  SCENE_FRAMES,
  sieve,
  simulatePrimeSpiral,
  SPIRAL_SIDE,
  timeOfNumber,
  TOTAL_FRAMES,
  ulamCoords,
  formatInt,
} from "./sim.ts";

const trace = simulatePrimeSpiral();

function isPrimeSlow(v: number): boolean {
  if (v < 2) return false;
  for (let f = 2; f * f <= v; f++) if (v % f === 0) return false;
  return true;
}

test("sieve agrees with trial division and known prime counts", () => {
  const small = sieve(20_000);
  for (let v = 0; v <= 20_000; v++) assert.equal(small[v] === 1, isPrimeSlow(v), `v=${v}`);
  // published values of the prime-counting function
  assert.equal(trace.primeCount[10], 4);
  assert.equal(trace.primeCount[100], 25);
  assert.equal(trace.primeCount[1_000], 168);
  assert.equal(trace.primeCount[10_000], 1_229);
  assert.equal(trace.primeCount[100_000], 9_592);
  assert.equal(trace.primeCount[250_000], 22_044);
  assert.equal(trace.primes.length, trace.primeCount[N_MAX]);
  // spot-check large primes against trial division
  for (let v = N_MAX - 2_000; v <= N_MAX; v++) assert.equal(trace.isPrime[v] === 1, isPrimeSlow(v));
});

test("Ulam walk: consecutive numbers are neighbours and 501 x 501 cells are filled exactly once", () => {
  const { xs, ys } = ulamCoords(N_MAX);
  const seen = new Uint8Array(SPIRAL_SIDE * SPIRAL_SIDE);
  const half = (SPIRAL_SIDE - 1) / 2;
  for (let k = 1; k <= N_MAX; k++) {
    if (k > 1) assert.equal(Math.abs(xs[k] - xs[k - 1]) + Math.abs(ys[k] - ys[k - 1]), 1);
    assert.ok(Math.abs(xs[k]) <= half && Math.abs(ys[k]) <= half);
    const idx = (ys[k] + half) * SPIRAL_SIDE + (xs[k] + half);
    assert.equal(seen[idx], 0);
    seen[idx] = 1;
  }
  // classic layout: 1 centre, 2 right, 3 up-right, 9 = 3^2 bottom-right corner
  assert.deepEqual([xs[1], ys[1], xs[2], ys[2], xs[3], ys[3], xs[9], ys[9]], [0, 0, 1, 0, 1, 1, 1, -1]);
});

test("Euler's n^2 + n + 41: prime for n = 0..39, 1681 = 41 x 41 at n = 40, one diagonal in the 41-start spiral", () => {
  assert.equal(trace.euler.length, 41);
  for (const term of trace.euler) {
    assert.equal(term.value, term.n * term.n + term.n + 41);
    assert.equal(term.isPrime, isPrimeSlow(term.value));
    assert.equal(term.x, term.y, `n=${term.n} is off the diagonal`);
  }
  assert.ok(trace.euler.slice(0, 40).every((e) => e.isPrime));
  const last = trace.euler[40];
  assert.equal(last.value, 1681);
  assert.equal(last.isPrime, false);
  assert.equal(last.smallestFactor, 41);
});

test("densest diagonal is a real count over every diagonal line", () => {
  const d = trace.densestDiagonal;
  assert.equal(d.members.length, d.primes);
  for (const p of d.members) {
    assert.equal(trace.isPrime[p], 1);
    assert.equal(d.kind === "sum" ? trace.xs[p] + trace.ys[p] : trace.xs[p] - trace.ys[p], d.c);
  }
  // denser than the average odd line by a wide margin
  assert.ok(d.primes / d.cells > 2.5 * (trace.primes.length / N_MAX));
});

test("timeline: 30 fps, 30-45 s, count is monotone and the HUD shows pi(n)", () => {
  assert.equal(PRIME_FPS, 30);
  assert.equal(END_CARD_FRAMES, 90);
  assert.ok(TOTAL_FRAMES / PRIME_FPS >= 30 && TOTAL_FRAMES / PRIME_FPS <= 45);
  assert.equal(trace.countByFrame[0], 1);
  for (let f = 1; f < TOTAL_FRAMES; f++) assert.ok(trace.countByFrame[f] >= trace.countByFrame[f - 1]);
  assert.equal(countAt(BEATS.countDone), N_MAX);
  assert.ok(countAt(BEATS.countDone - 0.2) < N_MAX);
  assert.equal(countAt(6), 49);
  for (const k of [2, 3, 49, 1000, 100_000]) assert.ok(countAt(timeOfNumber(k)) >= k && countAt(timeOfNumber(k) - 1e-3) < k);
  for (const f of [0, 30, 180, 400, 600, 629, 700, 1000, SCENE_FRAMES - 1]) {
    const hud = hudState(trace, f);
    assert.equal(hud.primes, trace.primeCount[hud.count]);
  }
  assert.equal(hudState(trace, SCENE_FRAMES - 1).count, N_MAX);
  assert.equal(formatInt(251001), "251,001");
});

test("painter: question on frame 0, every caption and HUD text >= MIN_UI_FONT_PX, true numbers in HUD", () => {
  const first = createMockCanvas();
  paintPrimeSpiral(first.ctx, trace, 0);
  const firstText = first.texts.map((t) => t.text).join(" | ");
  assert.match(firstText, /numbers in a spiral\./);
  assert.match(firstText, /light up only the primes\./);
  assert.match(firstText, /what do you see\?/);

  const sizeOf = (font: string) => Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 0);
  for (let f = 0; f < SCENE_FRAMES; f += 15) {
    const mock = createMockCanvas();
    paintPrimeSpiral(mock.ctx, trace, f);
    for (const t of mock.texts) {
      const isCellDigit = /^\d+$/.test(t.text) && t.y > 440 && t.y < 1520;
      if (isCellDigit) continue;
      assert.ok(sizeOf(t.font) >= MIN_UI_FONT_PX, `frame ${f}: "${t.text}" at ${t.font}`);
    }
  }
  const end = createMockCanvas();
  paintPrimeSpiral(end.ctx, trace, SCENE_FRAMES - 1);
  const endText = end.texts.map((t) => t.text).join("");
  assert.ok(endText.includes("251,001".replace(/,/g, "")) || endText.includes("251,001"));
  assert.match(end.texts.map((t) => t.text).join(" "), /no proof yet/);
});

test("audio: ticks only at the start, a note per prime, chord at the reveal, deterministic WAV", () => {
  const ev = buildAudioEvents(trace);
  const ticks = ev.filter((e) => e.kind === "tick");
  assert.ok(ticks.length >= 40 && ticks.length < 200, `ticks=${ticks.length}`);
  const lastTick = ticks[ticks.length - 1].value ?? 0;
  assert.ok(timeOfNumber(lastTick + 1) - timeOfNumber(lastTick) >= 1 / TICK_MAX_RATE - 1e-9);
  const mainPrimeNotes = ev.filter((e) => e.kind === "prime" && e.time <= BEATS.countDone + 1e-9);
  assert.equal(mainPrimeNotes.length, trace.primes.length);
  assert.equal(ev.filter((e) => e.kind === "chord").length, 1);
  assert.equal(ev.filter((e) => e.kind === "euler").length, 40);
  assert.equal(ev.filter((e) => e.kind === "break").length, 1);

  const a = synthesizePrimeSpiralAudio(trace);
  assert.equal(a.wav.length, 44 + Math.round((TOTAL_FRAMES / PRIME_FPS) * 48000) * 4);
  assert.ok(a.peakDb <= -1.5 && a.rmsDb > -40, `peak ${a.peakDb} rms ${a.rmsDb}`);
});
