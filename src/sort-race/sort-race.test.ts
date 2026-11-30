import assert from "node:assert/strict";
import test from "node:test";
import { createMockCanvas } from "../hits/mockCanvas.ts";
import {
  END_CARD_FRAMES,
  INTRO_FRAMES,
  LIVE_BUDGET,
  MIN_TEXT_PX,
  OP_CMP,
  OP_SWAP,
  OP_WRITE,
  SORT_ALGORITHMS,
  SORT_FPS,
  SORT_LAYOUT,
  SORT_SEED,
  SORT_STRIPS,
  applyOp,
  getSortRaceTrace,
  paintSortRace,
  rankingFootnotes,
  recordSort,
  shuffleStrips,
  simulateSortRace,
  stripFrequency,
  synthesizeSortRaceAudio,
} from "./index.ts";

function inversions(a: ArrayLike<number>): number {
  let inv = 0;
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (a[i] > a[j]) inv++;
  return inv;
}

test("shuffle is a deterministic permutation of the strips", () => {
  const a = shuffleStrips(SORT_STRIPS, SORT_SEED);
  const b = shuffleStrips(SORT_STRIPS, SORT_SEED);
  assert.deepEqual(a, b);
  assert.deepEqual([...a].sort((x, y) => x - y), Array.from({ length: SORT_STRIPS }, (_, i) => i));
  assert.ok(inversions(a) > SORT_STRIPS * 10, "shuffle should be well mixed");
});

test("every algorithm really sorts, and replaying its op log reproduces the result", () => {
  const input = shuffleStrips(SORT_STRIPS, SORT_SEED);
  const inv = inversions(input);
  for (const meta of SORT_ALGORITHMS) {
    const log = recordSort(meta.id, input);
    assert.deepEqual([...log.sorted], Array.from({ length: SORT_STRIPS }, (_, i) => i), `${meta.id} not sorted`);
    const a = Int32Array.from(input);
    let cmp = 0;
    let swp = 0;
    let wr = 0;
    for (let k = 0; k < log.length; k++) {
      const kind = log.ops[k * 3];
      if (kind === OP_CMP) cmp++;
      else if (kind === OP_SWAP) swp++;
      else if (kind === OP_WRITE) wr++;
      applyOp(a, log.ops, k);
    }
    assert.deepEqual(a, log.sorted, `${meta.id} replay mismatch`);
    assert.equal(cmp, log.comparisons);
    assert.equal(swp, log.swaps);
    assert.equal(wr, log.writes);
  }
  // Textbook identities on this exact input
  const n = SORT_STRIPS;
  assert.equal(recordSort("selection", input).comparisons, (n * (n - 1)) / 2);
  assert.equal(recordSort("bubble", input).swaps, inv, "bubble sort swaps = inversions");
  assert.equal(recordSort("insertion", input).swaps, inv, "insertion sort swaps = inversions");
  assert.ok(recordSort("selection", input).swaps <= n - 1);
  assert.equal(recordSort("merge", input).swaps, 0);
});

test("algorithms are correct on edge cases and other inputs", () => {
  const cases: number[][] = [[], [0], [1, 0], [0, 1, 2, 3], [3, 2, 1, 0], [...shuffleStrips(37, 7)], [...shuffleStrips(200, 99)]];
  for (const c of cases) {
    for (const meta of SORT_ALGORITHMS) {
      const log = recordSort(meta.id, c);
      assert.deepEqual([...log.sorted], [...c].sort((x, y) => x - y), `${meta.id} on ${c.length}`);
    }
  }
});

test("race stepper: common budget per frame, counters are real running totals, finish order = comparison order", () => {
  const trace = simulateSortRace();
  const n = trace.n;
  for (const p of trace.panels) {
    let prev = 0;
    for (let f = 0; f < trace.simFrames; f++) {
      const budget = f < INTRO_FRAMES ? 0 : f < trace.liveEnd ? LIVE_BUDGET : LIVE_BUDGET * trace.speedMultiplier;
      const spent = p.comparisons[f] - prev;
      assert.ok(spent <= budget, `${p.meta.id} overspent at ${f}`);
      if (f < p.finishFrame) assert.equal(spent, budget, `${p.meta.id} underspent at ${f} while unfinished`);
      prev = p.comparisons[f];
    }
    const last = trace.simFrames - 1;
    assert.equal(p.comparisons[last], p.log.comparisons);
    assert.equal(p.moves[last], p.log.swaps + p.log.writes);
    for (let i = 0; i < n; i++) assert.equal(p.snapshots[last * n + i], i, `${p.meta.id} not restored`);
    // Snapshot at the finish frame is already sorted, and the frame before is not.
    for (let i = 0; i < n; i++) assert.equal(p.snapshots[p.finishFrame * n + i], i);
    const before = p.finishFrame - 1;
    assert.ok([...p.snapshots.subarray(before * n, before * n + n)].some((v, i) => v !== i) || p.comparisons[before] < p.log.comparisons);
    assert.equal(p.comparisons[p.finishFrame], p.log.comparisons);
    assert.ok(p.comparisons[p.finishFrame - 1] < p.log.comparisons);
  }
  // Frame 0 shows the shuffle in every panel
  for (const p of trace.panels) assert.deepEqual([...p.snapshots.subarray(0, n)], [...trace.shuffled]);
  // Ranking is by comparisons and consistent with finish frames
  for (let i = 1; i < trace.ranking.length; i++) {
    assert.ok(trace.ranking[i - 1].log.comparisons <= trace.ranking[i].log.comparisons);
    assert.ok(trace.ranking[i - 1].finishFrame <= trace.ranking[i].finishFrame);
  }
  // The O(n log n) trio finishes in the live (1x) segment, the O(n^2) trio does not.
  const fast = new Set(["merge", "quick", "heap"]);
  for (const p of trace.panels) {
    if (fast.has(p.meta.id)) assert.ok(p.finishFrame < trace.liveEnd, `${p.meta.id} should finish live`);
    else assert.ok(p.finishFrame >= trace.liveEnd, `${p.meta.id} should need the sped-up segment`);
  }
  assert.ok(Number.isInteger(trace.speedMultiplier) && trace.speedMultiplier > 1);
});

test("timeline: 30 fps, 30-45 s including the 3 s end card, deterministic", () => {
  const trace = getSortRaceTrace();
  assert.equal(SORT_FPS, 30);
  assert.equal(END_CARD_FRAMES, 3 * SORT_FPS);
  const secs = trace.totalFrames / SORT_FPS;
  assert.ok(secs >= 30 && secs <= 45, `duration ${secs}s`);
  const again = simulateSortRace();
  assert.deepEqual(
    again.panels.map((p) => [p.log.comparisons, p.finishFrame]),
    trace.panels.map((p) => [p.log.comparisons, p.finishFrame]),
  );
});

test("painter: question on frame 0, all text >= 30 px and inside the safe area", () => {
  const trace = getSortRaceTrace();
  const frames = [0, INTRO_FRAMES + 5, trace.liveEnd - 1, trace.liveEnd + 10, trace.allDone + 5, trace.rankStart + 100, trace.sceneFrames - 1];
  for (const f of frames) {
    const mock = createMockCanvas();
    paintSortRace(mock.ctx, trace, f, null);
    assert.ok(mock.texts.length > 10, `frame ${f} has text`);
    for (const t of mock.texts) {
      const px = Number(/(\d+(?:\.\d+)?)px/.exec(t.font)?.[1] ?? 0);
      assert.ok(px >= MIN_TEXT_PX, `"${t.text}" at ${px}px on frame ${f}`);
      assert.ok(t.y > SORT_LAYOUT.safeTop && t.y < SORT_LAYOUT.safeBottom, `"${t.text}" y=${t.y} on frame ${f}`);
      assert.ok(t.x >= 40 && t.x <= 1040, `"${t.text}" x=${t.x}`);
    }
    if (f === 0) {
      const all = mock.texts.map((t) => t.text).join(" ");
      assert.match(all, /Which sorting algorithm/);
      assert.match(all, /Mona Lisa/);
      assert.match(all, /Which one finishes first\?/);
    }
  }
  const notes = rankingFootnotes(trace);
  assert.ok(notes.length >= 1);
});

test("audio: duration matches the clip, peak below -1.5 dBFS, pitches follow strip values", () => {
  const trace = getSortRaceTrace();
  const audio = synthesizeSortRaceAudio(trace);
  const dataBytes = audio.wav.length - 44;
  const seconds = dataBytes / 4 / 48000;
  assert.ok(Math.abs(seconds - trace.totalFrames / SORT_FPS) < 0.01, `wav ${seconds}s`);
  assert.ok(audio.peakDb < -1.5, `peak ${audio.peakDb}`);
  assert.ok(audio.rmsDb > -40, `rms ${audio.rmsDb}`);
  let prev = 0;
  for (let v = 0; v < SORT_STRIPS; v++) {
    const f = stripFrequency(v, SORT_STRIPS);
    assert.ok(f >= prev);
    prev = f;
  }
});
