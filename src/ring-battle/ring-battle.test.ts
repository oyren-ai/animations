import assert from "node:assert/strict";
import test from "node:test";
import { V2_FIELD, simulateField, type FieldParams } from "../ring-escape-3/sim.ts";
import { V3_FIELD, type TakeCues } from "../ring-escape-3/search.ts";
import { musicGain, SR } from "../ring-escape-3/mix.ts";
import { mixBattle } from "./mix.ts";
import {
  BURST_HOLD,
  burstAt,
  CONTESTANTS,
  DISCLAIMER,
  HOOK_LINES,
  hudOf,
  LEAD_CAPTION_SECONDS,
  MIN_UI_FONT_PX,
  storyOf,
} from "./paint.ts";
import {
  battleStopRule,
  burstsOf,
  DEFAULT_BATTLE_RULES,
  firstLeadOf,
  lastThirdStart,
  leadChangesOf,
  leaderOf,
  marginOf,
  scoreBattle,
  scoresAt,
} from "./score.ts";
import { battleParams } from "./setup.ts";
import { battleFromJson, battleToJson, noticeableClashes, simulateBattle, startOf, type BattleEscape, type BattleParams, type BattleTrace } from "./sim.ts";
import { battleSheetMoments, captionOf } from "../../scripts/ring-battle.ts";

const FPS = 30;
const esc = (t: number, ball: number, ring: number): BattleEscape => ({ t, ball, ring, angle: 0, r: 262 });

/** A trace that holds only an escape log (for the scoreboard and the rules). */
function fakeTrace(escapes: BattleEscape[], nRings: number, balls = 3): BattleTrace {
  const params: BattleParams = { ...V3_FIELD, nRings, balls, collide: true };
  const frames = 1400;
  return {
    seed: 1,
    params,
    phi: new Float64Array(nRings),
    omega: new Float64Array(nRings),
    bx: Array.from({ length: balls }, () => new Float64Array(frames + 1)),
    by: Array.from({ length: balls }, () => new Float64Array(frames + 1)),
    inner: new Int32Array(frames + 1),
    coll: new Float64Array(frames + 1),
    bounces: [],
    escapes,
    clashes: [],
  };
}

const CUES: TakeCues = { sceneSec: 43.5, buildStart: 21.46, buildPeak: 24.49, resolution: 40.606, targets: [], lively: [] };

/**
 * A race that passes every default rule: 30 single escapes early (lead changes among small numbers), then bursts
 * that swap the lead in the last third, the last ring on the final chord, won by 4.
 */
function passingRace(): BattleEscape[] {
  const out: BattleEscape[] = [];
  let ring = 0;
  const order = [0, 1, 1, 2, 2, 2, 0, 0, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2];
  order.forEach((b, i) => out.push(esc(1 + i * 1.2, b, ring++)));
  const burst = (ball: number, t0: number, t1: number, n: number) => {
    for (let i = 0; i < n; i++) out.push(esc(t0 + ((t1 - t0) * i) / Math.max(1, n - 1), ball, ring++));
  };
  // after the singles: Claude 7, Codex 6, Gemini 7
  burst(1, 30, 31, 900); // Codex far ahead (906)
  burst(0, 34, 35, 1237); // Claude passes (1,244)
  burst(2, 37, 38, 501); // Gemini comes back into it (508)
  // Codex closes and passes Claude on the last rings, the last one on the chord: 1,248 to 1,244
  burst(1, 39.5, CUES.resolution, 3000 - ring);
  return out;
}

// ---------------------------------------------------------------------------------------------------
// physics

test("physics: one ball without collisions is version 3's simulateField, bit for bit", () => {
  for (const [field, seed] of [
    [V3_FIELD, 81901],
    [V2_FIELD, 32783],
  ] as [FieldParams, number][]) {
    const a = simulateField(field, seed, 600);
    const b = simulateBattle({ ...field, balls: 1, collide: false }, seed, 600);
    assert.equal(b.escapes.length, a.escapes.length);
    a.escapes.forEach((e, i) => assert.deepEqual({ t: b.escapes[i].t, ring: b.escapes[i].ring, angle: b.escapes[i].angle, r: b.escapes[i].r }, e));
    assert.equal(b.bounces.length, a.bounces.length);
    a.bounces.forEach((x, i) => assert.deepEqual([b.bounces[i].t, b.bounces[i].x, b.bounces[i].y, b.bounces[i].kind, b.bounces[i].missPx], [x.t, x.x, x.y, x.kind, x.missPx]));
    assert.deepEqual(Array.from(b.bx[0]), Array.from(a.bx));
    assert.deepEqual(Array.from(b.by[0]), Array.from(a.by));
    assert.deepEqual(Array.from(b.coll), Array.from(a.coll));
  }
});

test("physics: deterministic, every ball keeps its speed and stays inside the innermost unbroken ring", () => {
  const p = battleParams(CUES);
  const a = simulateBattle(p, 4242, 600);
  const b = simulateBattle(p, 4242, 600);
  assert.equal(battleToJson(a), battleToJson(b));
  for (let f = 1; f <= 600; f++) {
    const k = a.inner[f];
    if (k >= p.nRings) break;
    const R = p.r0 + p.spacing * (k - a.coll[f]);
    for (let i = 0; i < p.balls; i++) {
      assert.ok(Math.hypot(a.bx[i][f], a.by[i][f]) <= R + 1e-6, `ball ${i} outside ring ${k} at frame ${f}`);
      const d = Math.hypot(a.bx[i][f] - a.bx[i][f - 1], a.by[i][f] - a.by[i][f - 1]);
      assert.ok(d <= p.ballSpeed / FPS + 1e-6, `ball ${i} moved ${d} px in one frame`);
    }
  }
});

test("physics: the start is fair (same distance, evenly spaced, same speed, same angle to the radius)", () => {
  const s = startOf(V3_FIELD, 3, 0.7, 0.4);
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(Math.hypot(s.x[i], s.y[i]) - V3_FIELD.startRadius) < 1e-9);
    assert.ok(Math.abs(Math.hypot(s.vx[i], s.vy[i]) - V3_FIELD.ballSpeed) < 1e-9);
    const out = Math.atan2(s.vy[i], s.vx[i]) - Math.atan2(s.y[i], s.x[i]);
    assert.ok(Math.abs(Math.atan2(Math.sin(out), Math.cos(out)) - 0.4) < 1e-9);
  }
  const d01 = Math.hypot(s.x[0] - s.x[1], s.y[0] - s.y[1]);
  const d12 = Math.hypot(s.x[1] - s.x[2], s.y[1] - s.y[2]);
  assert.ok(Math.abs(d01 - d12) < 1e-9);
});

test("physics: two balls that meet bounce off each other (elastic, speeds kept)", () => {
  const p: BattleParams = { ...V3_FIELD, nRings: 50, balls: 2, collide: true };
  const head = { x: [-40, 40], y: [0, 0], vx: [p.ballSpeed, -p.ballSpeed], vy: [0, 0] };
  const tr = simulateBattle(p, 3, 6, { start: head });
  assert.ok(tr.clashes.length >= 1, "they hit");
  const c = tr.clashes[0];
  assert.ok(Math.abs(c.t - (40 - p.ballR) / p.ballSpeed) < 2 / (p.fps * p.substeps), `head-on hit at ${c.t}`);
  assert.ok(tr.bx[0][6] < 0 && tr.bx[1][6] > 0, "they came back apart");
  const ghost = simulateBattle({ ...p, collide: false }, 3, 6, { start: head });
  assert.equal(ghost.clashes.length, 0);
  assert.ok(ghost.bx[0][6] > 0, "without collisions they pass through each other");
});

test("only real hits get a flash and a knock: two balls pressed together by a closing ring do not strobe", () => {
  const pressed = Array.from({ length: 400 }, (_, i) => ({ t: 37 + i / 1920, a: 1, b: 2, x: 0, y: 0, speed: 40 + (i % 4) * 30 }));
  const hard = [
    { t: 37.1, a: 1, b: 2, x: 0, y: 0, speed: 900 },
    { t: 37.2, a: 1, b: 2, x: 0, y: 0, speed: 900 },
    { t: 37.5, a: 1, b: 2, x: 0, y: 0, speed: 900 },
    { t: 37.21, a: 0, b: 1, x: 0, y: 0, speed: 700 },
  ];
  const hits = noticeableClashes([...pressed, ...hard].sort((p, q) => p.t - q.t));
  assert.deepEqual(
    hits.map((h) => [h.t, h.a, h.b]),
    [
      [37.1, 1, 2],
      [37.21, 0, 1],
      [37.5, 1, 2],
    ],
  );
});

test("crediting: the escape goes to the ball that slips through the gap", () => {
  const p: BattleParams = { ...V3_FIELD, nRings: 200, balls: 3, collide: true, alignT: 1000 };
  for (const runner of [0, 1, 2]) {
    // aim `runner` at the middle of ring 0's gap where it will be when the ball gets there; the others away from it
    const probe = simulateBattle(p, 77, 1, { start: startOf(p, 3, 0, 0) });
    const tHit = (p.r0 - 20) / p.ballSpeed;
    const gapMid = probe.phi[0] + probe.omega[0] * tHit;
    const start = { x: [] as number[], y: [] as number[], vx: [] as number[], vy: [] as number[] };
    for (let i = 0; i < 3; i++) {
      const a = i === runner ? gapMid : gapMid + Math.PI + (i - 1) * 0.5;
      start.x.push(20 * Math.cos(a));
      start.y.push(20 * Math.sin(a));
      start.vx.push(p.ballSpeed * Math.cos(a));
      start.vy.push(p.ballSpeed * Math.sin(a));
    }
    const tr = simulateBattle(p, 77, 12, { start });
    assert.ok(tr.escapes.length >= 1, "an escape happens");
    assert.equal(tr.escapes[0].ring, 0);
    assert.equal(tr.escapes[0].ball, runner, `ring 0 is credited to ball ${runner}`);
  }
});

test("crediting: a ring is credited once, to one ball; rings break in order", () => {
  const tr = simulateBattle(battleParams(CUES), 1331, 1305);
  tr.escapes.forEach((e, i) => {
    assert.equal(e.ring, i);
    assert.ok(e.ball >= 0 && e.ball < 3);
    if (i) assert.ok(e.t >= tr.escapes[i - 1].t);
  });
});

test("trace JSON round trip keeps every ball, escape, bounce and clash", () => {
  const tr = simulateBattle(battleParams(CUES), 99, 200);
  const back = battleFromJson(battleToJson(tr));
  assert.equal(back.bx.length, 3);
  assert.deepEqual(Array.from(back.bx[2]), Array.from(tr.bx[2]));
  assert.deepEqual(back.escapes, tr.escapes);
  assert.deepEqual(back.clashes, tr.clashes);
  assert.deepEqual(
    back.bounces.map((b) => b.missPx),
    tr.bounces.map((b) => b.missPx),
  );
});

// ---------------------------------------------------------------------------------------------------
// scoreboard

test("scoreboard: scores, leader (no leader on a tie), margin", () => {
  const e = [esc(1, 0, 0), esc(2, 1, 1), esc(3, 1, 2), esc(4, 2, 3)];
  assert.deepEqual(scoresAt(e, 3, 0.5), [0, 0, 0]);
  assert.deepEqual(scoresAt(e, 3, 1), [1, 0, 0]);
  assert.deepEqual(scoresAt(e, 3, 3), [1, 2, 0]);
  assert.equal(leaderOf([0, 0, 0]), -1);
  assert.equal(leaderOf([1, 0, 0]), 0);
  assert.equal(leaderOf([1, 1, 0]), -1);
  assert.equal(leaderOf([1, 2, 2]), -1);
  assert.equal(leaderOf([1, 2, 1]), 1);
  assert.equal(marginOf([1520, 1490, 0]), 30);
  assert.equal(marginOf([5, 5, 2]), 0);
});

test("scoreboard: a lead change is a different ball going strictly ahead; ties and the first lead do not count", () => {
  // A leads, B ties, B ahead (change A->B), A ties, A ahead (change B->A), C ties at the top with A, A ahead again (no change)
  const balls = [0, 1, 1, 0, 0, 2, 2, 2, 0];
  const e = balls.map((b, i) => esc(i + 1, b, i));
  const lcs = leadChangesOf(e, 3);
  assert.deepEqual(
    lcs.map((l) => [l.t, l.from, l.to]),
    [
      [3, 0, 1],
      [5, 1, 0],
    ],
  );
  assert.deepEqual(lcs[0].scores, [1, 2, 0]);
  assert.deepEqual(firstLeadOf(e, 3), { t: 1, ball: 0 });
  // C going strictly ahead after a three-way tie is a change from the last leader
  const lcs2 = leadChangesOf([...e, esc(10, 2, 9), esc(11, 2, 10)], 3);
  assert.deepEqual(lcs2[lcs2.length - 1].from, 0);
  assert.deepEqual(lcs2[lcs2.length - 1].to, 2);
});

test("scoreboard: bursts are one ball's escapes with nobody else in between", () => {
  const e = [esc(1, 0, 0), esc(1.1, 0, 1), esc(1.2, 1, 2), esc(1.25, 0, 3), esc(2, 0, 4)];
  assert.deepEqual(
    burstsOf(e, 0.3).map((b) => [b.ball, b.count]),
    [
      [0, 2],
      [1, 1],
      [0, 1],
      [0, 1],
    ],
  );
});

test("the story: per-frame scores and leader read straight from the escape log", () => {
  const tr = simulateBattle(battleParams(CUES), 1331, 1305);
  const story = storyOf(tr, 1305, FPS);
  for (const f of [0, 30, 200, 700, 1000, 1100, 1200, 1305]) {
    const want = scoresAt(tr.escapes, 3, f / FPS + 1e-9);
    assert.deepEqual(
      story.scores.map((s) => s[f]),
      want,
      `frame ${f}`,
    );
    assert.equal(story.leader[f], leaderOf(want));
  }
});

test("captions are true when they show: 'takes the lead' only right after that ball took it; the winner only after the race", () => {
  const tr = fakeTrace(passingRace(), 3000);
  const story = storyOf(tr, 1305, FPS);
  const lcs = leadChangesOf(tr.escapes, 3);
  for (let f = 0; f <= 1305; f++) {
    const h = hudOf(tr, story, f);
    const t = f / FPS;
    if (h.caption && h.caption.segs[1]?.text === " takes the lead") {
      const ball = h.caption.segs[0].ball;
      const recent = lcs.filter((l) => l.t <= t + 1e-9 && t - l.t <= LEAD_CAPTION_SECONDS + 1e-9);
      assert.ok(recent.length && recent[recent.length - 1].to === ball, `frame ${f}: ${CONTESTANTS[ball ?? 0].name} takes the lead`);
    }
    assert.equal(h.result !== null, t >= story.overAt, `frame ${f}`);
    assert.equal(h.cards.reduce((a, c) => a + c.score, 0) + h.left, 3000);
  }
  // a real race: "so close" names a ball that just grazed the innermost gap, and never shows over an escape
  const real = simulateBattle(battleParams(CUES), 1331, 1305);
  const rs = storyOf(real, 1305, FPS);
  let shown = 0;
  for (let f = 0; f <= 1305; f++) {
    const c = hudOf(real, rs, f).caption;
    if (!c || c.segs[1]?.text !== ": so close") continue;
    shown++;
    const t = f / FPS;
    const ball = c.segs[0].ball;
    assert.ok(
      real.bounces.some((b) => b.ball === ball && b.missPx <= 12 && b.t <= t + 1e-9 && t - b.t <= 0.9 + 1e-9),
      `frame ${f}: a real near miss by ${CONTESTANTS[ball ?? 0].name}`,
    );
    assert.ok(!real.escapes.some((e) => e.t > t - 0.3 && e.t <= t + 1e-9), `frame ${f}: no escape under "so close"`);
  }
  assert.ok(shown > 0, "the race has near misses");
  // "X needs N to lead": X trails, is on a run right now, and N is exactly what it takes with the rings left
  let chases = 0;
  for (let f = 0; f <= 1305; f++) {
    const h = hudOf(tr, story, f);
    if (h.caption?.kind !== "chase") continue;
    chases++;
    const ball = h.caption.segs[0].ball ?? -1;
    const sc = scoresAt(tr.escapes, 3, f / FPS + 1e-9);
    const lead = leaderOf(sc);
    assert.ok(lead >= 0 && lead !== ball, `frame ${f}: the chaser is not leading`);
    const need = sc[lead] - sc[ball] + 1;
    assert.equal(h.caption.segs[1].text, ` needs ${need.toLocaleString("en-US")} to lead`);
    assert.ok(need <= h.left, `frame ${f}: it can still pass`);
    assert.ok(tr.escapes.some((e) => e.ball === ball && e.t <= f / FPS + 1e-9 && f / FPS - e.t < 0.3), `frame ${f}: the chaser is on a run`);
  }
  assert.ok(chases > 0, "Codex's last run is a chase");
  const end = hudOf(tr, story, 1305);
  const decisive = lcs[lcs.length - 1];
  assert.equal(end.result?.decider?.text, `took the lead with ${3000 - decisive.ring - 1} rings to go`);
  assert.equal(end.result?.headline.segs[0].text, `${CONTESTANTS[story.winner].name} wins`);
  assert.equal(end.result?.sub.text, `by ${story.margin} rings`);
  assert.equal(end.disclaimer?.text, DISCLAIMER);
});

test("'+N in a row' counts only that ball's escapes in its burst, and fades after it", () => {
  // Claude 6 in a row, Codex 1, Claude 2 more (a small burst does not hide the 6), Codex 1
  const e = [0, 0.05, 0.1, 0.15, 0.2, 0.25].map((d, i) => esc(1 + d, 0, i));
  e.push(esc(1.3, 1, 6), esc(1.32, 0, 7), esc(1.34, 0, 8), esc(1.4, 1, 9));
  const tr = fakeTrace(e, 100);
  const story = storyOf(tr, 300, FPS);
  assert.deepEqual(burstAt(story, e, 0, 1.12), { n: 0, alpha: 0 }, "three escapes: not yet");
  assert.equal(burstAt(story, e, 0, 1.2).n, 5);
  assert.equal(burstAt(story, e, 0, 1.25).n, 6);
  assert.equal(burstAt(story, e, 0, 1.36).n, 6, "the two after Codex's escape are a new, small burst");
  assert.ok(burstAt(story, e, 0, 1.25 + BURST_HOLD / 2).alpha < 1);
  assert.equal(burstAt(story, e, 0, 1.25 + BURST_HOLD + 0.01).n, 0);
  assert.equal(burstAt(story, e, 1, 1.4).n, 0);
});

test("hook, names and every text on screen at phone size", () => {
  assert.deepEqual(HOOK_LINES(3000, 3), ["3 AIs. 3,000 rings.", "who escapes the most?"]);
  assert.deepEqual(
    CONTESTANTS.map((c) => c.name),
    ["Claude", "Codex", "Gemini"],
  );
  assert.equal(DISCLAIMER, "just physics, not a benchmark");
  const tr = fakeTrace(passingRace(), 3000);
  const story = storyOf(tr, 1305, FPS);
  for (const f of [0, 40, 600, 1220, 1300]) {
    const h = hudOf(tr, story, f);
    for (const x of [...h.hook, h.result?.sub, h.disclaimer]) if (x) assert.ok(x.size >= MIN_UI_FONT_PX);
    if (h.caption) assert.ok(h.caption.size >= MIN_UI_FONT_PX);
  }
});

// ---------------------------------------------------------------------------------------------------
// the race rules

test("rules: a close race that ends on the final chord passes; the reasons a race fails are named", () => {
  const tr = fakeTrace(passingRace(), 3000);
  const s = scoreBattle(tr, CUES);
  assert.ok(s.ok, s.why.join("; "));
  assert.equal(s.winner, 1);
  assert.equal(s.final.reduce((a, b) => a + b, 0), 3000);
  assert.ok(s.lateLeadChanges >= 1 && s.leadChanges.length >= 2);
  assert.ok(s.lastLeadChange >= lastThirdStart(CUES));

  const late = passingRace().map((e) => ({ ...e, t: e.t > 39 ? e.t + 0.05 : e.t }));
  assert.match(scoreBattle(fakeTrace(late, 3000), CUES).why.join(";"), /final escape \+0\.050 s from the final chord/);
  const short = passingRace().slice(0, -1);
  assert.match(scoreBattle(fakeTrace(short, 3000), CUES).why.join(";"), /1 rings left/);
  const runaway = passingRace().map((e) => (e.t > 37 && e.t < 38.5 ? { ...e, ball: 1 } : e));
  assert.match(scoreBattle(fakeTrace(runaway, 3000), CUES).why.join(";"), /won by \d+ rings/);
  const quiet = passingRace().filter((e, i) => e.t > 27.5 || i < 3);
  assert.match(scoreBattle(fakeTrace(quiet, quiet.length), CUES).why.join(";"), /only 3 escapes before the last third/);
});

test("rules: the score never looks at which ball wins (swapping the names changes nothing)", () => {
  const race = passingRace();
  const base = scoreBattle(fakeTrace(race, 3000), CUES);
  for (const perm of [
    [1, 2, 0],
    [2, 0, 1],
    [0, 2, 1],
  ]) {
    const s = scoreBattle(
      fakeTrace(
        race.map((e) => ({ ...e, ball: perm[e.ball] })),
        3000,
      ),
      CUES,
    );
    assert.equal(s.ok, base.ok);
    assert.equal(s.score, base.score);
    assert.equal(s.winner, perm[base.winner]);
  }
});

test("rules: the search's early exits never drop a race that passes", () => {
  const race = passingRace();
  const stop = battleStopRule(CUES, DEFAULT_BATTLE_RULES, { fps: FPS, nRings: 3000, balls: 3 });
  let i = 0;
  for (let f = 0; f <= Math.ceil(CUES.sceneSec * FPS); f++) {
    while (i < race.length && race[i].t <= f / FPS) i++;
    assert.equal(stop(f, race.slice(0, i)), false, `frame ${f}`);
  }
  // and it does drop a runaway: 400 rings ahead with 300 left
  const run = battleStopRule(CUES, DEFAULT_BATTLE_RULES, { fps: FPS, nRings: 3000, balls: 3 });
  const lead = Array.from({ length: 2700 }, (_, k) => esc(30 + k * 0.001, k < 1550 ? 0 : k < 2700 - 1 ? 1 : 2, k));
  assert.equal(run(1000, lead), true);
});

test("caption line and contact sheet moments come from the race", () => {
  const tr = fakeTrace(passingRace(), 3000);
  const s = scoreBattle(tr, CUES);
  assert.equal(
    captionOf(tr, s),
    `3 AIs. 3,000 rings. Who escapes the most? ${s.leadChanges.length} lead changes, the last one in the final second. Real physics from one seed, nothing scripted. Just physics, not a benchmark.`,
  );
  assert.ok(!/Claude|Codex|Gemini/.test(captionOf(tr, s)), "the caption does not give the winner away");
  const pts = battleSheetMoments(tr, CUES, s, 46.5);
  assert.equal(pts.length, 12);
  pts.forEach((t, i) => {
    assert.ok(t >= 0 && t < 46.5);
    if (i) assert.ok(t > pts[i - 1]);
  });
});

// ---------------------------------------------------------------------------------------------------
// sound

test("mix: about 20 % while no ball escapes, full at every escape of any ball, free after the last ring", () => {
  const race = passingRace();
  const tr = fakeTrace(race, 3000);
  const env = { quietGain: 0.2, easeSeconds: 0.6, attackSeconds: 0.012 };
  const n = Math.round(43.5 * SR);
  const tone = new Float32Array(n).map((_, i) => 0.2 * Math.sin((2 * Math.PI * 440 * i) / SR));
  const mix = mixBattle(tr, { left: tone, right: tone, sampleRate: SR }, 43.5, 46.5, env, 4);
  const at = (t: number) => mix.gain[Math.round(t * SR)];
  for (const e of race.slice(0, 20)) assert.ok(at(e.t + 0.013) > 0.99, `full after ${CONTESTANTS[e.ball].name}'s escape at ${e.t}`);
  assert.ok(Math.abs(at(1.0 + 1.2 * 0.5 + 0.61) - 0.2) < 1e-6 || at(2.81) <= 0.2 + 1e-6);
  assert.ok(Math.abs(at(0.5) - 0.2) < 1e-6, "quiet before the first escape");
  assert.equal(at(42), 1, "free after the last ring");
  assert.equal(musicGain([1], 1.7, env), 0.2);
  assert.ok(mix.peakDb <= -1.4);
});
