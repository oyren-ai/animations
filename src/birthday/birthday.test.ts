import assert from "node:assert/strict";
import test from "node:test";
import {
  BIRTHDAY_FPS,
  BIRTHDAY_ROOMS,
  BIRTHDAY_SEED,
  BIRTHDAY_LAYOUT,
  CARD_START_FRAME,
  DAYS_IN_YEAR,
  FAST_END_FRAME,
  HIST_MAX,
  HIST_MIN,
  HYPER_END_FRAME,
  INTRO_FRAMES,
  MIN_TEXT_PX,
  RAPID_END_FRAME,
  ROOM1_MATCH_FRAME,
  SCENE_FRAMES,
  SLOW_END_FRAME,
  TOTAL_FRAMES,
  TURBO_END_FRAME,
  BIRTHDAY_SR,
  completedRoomsAtFrame,
  computeHistogramUpTo,
  formatDayOfYear,
  frameViewAt,
  pairCount,
  paintBirthdayParadox,
  readRoom,
  simulateBirthdayParadox,
  synthesizeBirthdayAudio,
  theoreticalMatchProb,
} from "./index.ts";

function makeAuditCanvasContext(): {
  ctx: CanvasRenderingContext2D;
  minFontPx: number;
  drawnTexts: Array<{ text: string; fontPx: number; y: number }>;
} {
  let currentFont = "600 30px Inter";
  const drawnTexts: Array<{ text: string; fontPx: number; y: number }> = [];
  let minFontPx = Number.POSITIVE_INFINITY;

  const parsePx = (font: string): number => {
    const m = /(\d+(?:\.\d+)?)px/.exec(font);
    return m ? Number(m[1]) : 30;
  };

  const noop = () => {};
  const gradStub = { addColorStop: noop };

  const target: Record<string, unknown> = {
    get font() {
      return currentFont;
    },
    set font(v: string) {
      currentFont = v;
    },
    measureText(str: string) {
      const px = parsePx(currentFont);
      return { width: str.length * px * 0.56 };
    },
    fillText(str: string, _x: number, y: number) {
      const px = parsePx(currentFont);
      if (px < minFontPx) minFontPx = px;
      drawnTexts.push({ text: String(str), fontPx: px, y });
    },
    createLinearGradient: () => gradStub,
    createRadialGradient: () => gradStub,
    save: noop,
    restore: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    fillRect: noop,
    strokeRect: noop,
    fill: noop,
    stroke: noop,
    clip: noop,
    setLineDash: noop,
  };

  const ctx = new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) return obj[prop as string];
      return noop;
    },
    set(obj, prop, val) {
      obj[prop as string] = val;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;

  return {
    ctx,
    get minFontPx() {
      return minFontPx;
    },
    drawnTexts,
  };
}

test("seeded 10,000-room simulation satisfies exact birthday-match rules on every room and settles at 23", () => {
  const a = simulateBirthdayParadox(BIRTHDAY_ROOMS, BIRTHDAY_SEED);
  const b = simulateBirthdayParadox(BIRTHDAY_ROOMS, BIRTHDAY_SEED);

  // Bit-for-bit determinism
  assert.deepEqual(a.roomSizes, b.roomSizes);
  assert.deepEqual(a.matchDay, b.matchDay);
  assert.deepEqual(a.allBirthdays, b.allBirthdays);
  assert.deepEqual(a.medianAfter, b.medianAfter);

  let histSum = 0;
  for (let k = 0; k < a.finalHist.length; k++) histSum += a.finalHist[k];
  assert.equal(histSum, BIRTHDAY_ROOMS);

  // Audit EVERY single room out of 10,000 for exact first-duplicate termination
  const seen = new Int32Array(DAYS_IN_YEAR);
  for (let r = 0; r < BIRTHDAY_ROOMS; r++) {
    const rec = readRoom(a, r);
    assert.equal(rec.roomNumber, r + 1);
    assert.ok(rec.peopleCount >= 2 && rec.peopleCount <= DAYS_IN_YEAR + 1);
    assert.equal(rec.birthdays.length, rec.peopleCount);
    assert.equal(rec.matchB, rec.peopleCount - 1);
    assert.ok(rec.matchA >= 0 && rec.matchA < rec.matchB);
    assert.equal(rec.birthdays[rec.matchA], rec.matchDay);
    assert.equal(rec.birthdays[rec.matchB], rec.matchDay);

    seen.fill(-1);
    for (let i = 0; i < rec.peopleCount - 1; i++) {
      const d = rec.birthdays[i];
      assert.ok(d >= 0 && d < DAYS_IN_YEAR);
      assert.equal(seen[d], -1, `Room ${r + 1} had an earlier unreported duplicate at index ${i}`);
      seen[d] = i;
    }
    assert.equal(seen[rec.matchDay], rec.matchA);
  }

  // Empirical 50% median settles cleanly at 23 people (matching exact theory)
  assert.equal(a.finalMedian, 23);
  assert.ok(a.finalLe22 < BIRTHDAY_ROOMS / 2, `expected <=22 (${a.finalLe22}) < 5000`);
  assert.ok(a.finalLe23 >= BIRTHDAY_ROOMS / 2, `expected <=23 (${a.finalLe23}) >= 5000`);
  assert.ok(a.finalMin >= HIST_MIN && a.finalMax <= HIST_MAX, `all rooms fit in [${HIST_MIN}, ${HIST_MAX}]`);

  // Theoretical reference sanity
  assert.ok(theoreticalMatchProb(22) < 0.5 && theoreticalMatchProb(23) > 0.5);
  assert.equal(pairCount(23), 253);
  assert.equal(formatDayOfYear(0), "Jan 1");
  assert.equal(formatDayOfYear(58), "Feb 28");
  assert.equal(formatDayOfYear(59), "Mar 1");
  assert.equal(formatDayOfYear(364), "Dec 31");
});

test("timeline is strictly monotonic, hits clean room milestones, and runs 30-45 s at 30 fps", () => {
  const trace = simulateBirthdayParadox();
  const totalSec = TOTAL_FRAMES / BIRTHDAY_FPS;
  assert.equal(BIRTHDAY_FPS, 30);
  assert.ok(totalSec >= 30 && totalSec <= 45, `duration ${totalSec}s must be within 30..45s`);

  let prevRooms = 0;
  for (let f = 0; f < SCENE_FRAMES; f++) {
    const rooms = completedRoomsAtFrame(trace, f);
    assert.ok(rooms >= prevRooms, `completedRooms regressed at frame ${f}: ${rooms} < ${prevRooms}`);
    prevRooms = rooms;
  }

  assert.equal(completedRoomsAtFrame(trace, 0), 0);
  assert.equal(completedRoomsAtFrame(trace, INTRO_FRAMES), 0);
  assert.equal(completedRoomsAtFrame(trace, ROOM1_MATCH_FRAME - 1), 0);
  assert.equal(completedRoomsAtFrame(trace, ROOM1_MATCH_FRAME), 1);
  assert.equal(completedRoomsAtFrame(trace, SLOW_END_FRAME - 1), 1);
  assert.equal(completedRoomsAtFrame(trace, FAST_END_FRAME - 1), 15);
  assert.equal(completedRoomsAtFrame(trace, RAPID_END_FRAME - 1), 100);
  assert.equal(completedRoomsAtFrame(trace, TURBO_END_FRAME - 1), 1_000);
  assert.equal(completedRoomsAtFrame(trace, HYPER_END_FRAME - 1), 10_000);
  assert.equal(completedRoomsAtFrame(trace, CARD_START_FRAME), 10_000);

  // Verify partial histogram sums exactly match completedRooms
  for (const probe of [1, 15, 100, 1000, 10000]) {
    const h = computeHistogramUpTo(trace, probe);
    let s = 0;
    for (let i = 0; i < h.length; i++) s += h[i];
    assert.equal(s, probe);
  }
});

test("painter renders cleanly across all phases with >= 30 px text, safe brand margins, and verbatim hook/payoff", () => {
  const trace = simulateBirthdayParadox();
  const keyFrames = [
    0,
    INTRO_FRAMES + 10,
    92, // Room #1 near-miss (#4 May 12 next to #2 May 11)
    ROOM1_MATCH_FRAME + 12,
    SLOW_END_FRAME + 14,
    FAST_END_FRAME + 30,
    RAPID_END_FRAME + 45,
    TURBO_END_FRAME + 75,
    HYPER_END_FRAME + 20,
    CARD_START_FRAME + 40,
    SCENE_FRAMES - 1,
  ];

  let sawHookLine1 = false;
  let sawHookLine2 = false;
  let sawHookLine3 = false;
  let sawPayoff1 = false;
  let sawPayoff2 = false;

  for (const frame of keyFrames) {
    const audit = makeAuditCanvasContext();
    paintBirthdayParadox(audit.ctx, trace, frame);
    assert.ok(audit.drawnTexts.length > 0, `frame ${frame} drew no text`);
    assert.ok(
      audit.minFontPx >= MIN_TEXT_PX,
      `frame ${frame} drew text below ${MIN_TEXT_PX}px: ${audit.minFontPx}px`,
    );

    for (const item of audit.drawnTexts) {
      assert.ok(
        item.y >= BIRTHDAY_LAYOUT.safeTop && item.y <= BIRTHDAY_LAYOUT.safeBottom,
        `frame ${frame} text "${item.text}" at y=${item.y} intruded into Oyren brand band`,
      );
      if (item.text.includes("how many people until")) sawHookLine1 = true;
      if (item.text.includes("share a birthday?")) sawHookLine2 = true;
      if (item.text.includes("guess before the end.")) sawHookLine3 = true;
      if (item.text === "just 23 people.") sawPayoff1 = true;
      if (item.text === "most guess 183.") sawPayoff2 = true;
    }
  }

  assert.ok(sawHookLine1 && sawHookLine2 && sawHookLine3, "verbatim hook must appear on screen");
  assert.ok(sawPayoff1 && sawPayoff2, "verbatim payoff ('just 23 people.' / 'most guess 183.') must appear");

  // Confirm Frame 0 already shows the hook immediately
  const f0 = makeAuditCanvasContext();
  paintBirthdayParadox(f0.ctx, trace, 0);
  assert.ok(f0.drawnTexts.some((t) => t.text.includes("how many people until")));
  assert.ok(f0.drawnTexts.some((t) => t.text.includes("guess before the end.")));
  assert.equal(frameViewAt(trace, CARD_START_FRAME + 30).currentMedian, 23);
});

test("procedural stereo audio has exact WAV header, matching duration, and safe headroom", () => {
  const trace = simulateBirthdayParadox();
  const resA = synthesizeBirthdayAudio(trace);
  const resB = synthesizeBirthdayAudio(trace);

  // Determinism
  assert.deepEqual(resA.wav, resB.wav);

  const view = new DataView(resA.wav.buffer, resA.wav.byteOffset, resA.wav.byteLength);
  const riff = String.fromCharCode(resA.wav[0], resA.wav[1], resA.wav[2], resA.wav[3]);
  const wave = String.fromCharCode(resA.wav[8], resA.wav[9], resA.wav[10], resA.wav[11]);
  assert.equal(riff, "RIFF");
  assert.equal(wave, "WAVE");
  assert.equal(view.getUint16(22, true), 2); // stereo
  assert.equal(view.getUint32(24, true), BIRTHDAY_SR); // 48 kHz
  assert.equal(view.getUint16(34, true), 16); // 16-bit PCM

  const dataBytes = view.getUint32(40, true);
  const sampleFrames = dataBytes / 4;
  const expectedSamples = Math.round((TOTAL_FRAMES * BIRTHDAY_SR) / BIRTHDAY_FPS);
  assert.equal(sampleFrames, expectedSamples);

  assert.ok(Number.isFinite(resA.peakDb) && resA.peakDb <= -1.5 && resA.peakDb >= -8, `peakDb=${resA.peakDb}`);
  assert.ok(Number.isFinite(resA.rmsDb) && resA.rmsDb >= -30 && resA.rmsDb <= -12, `rmsDb=${resA.rmsDb}`);
});
