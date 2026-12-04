import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BALL_R, COURSE_L, COURSE_R, buildCourse } from "./course.ts";
import { CROSSFADE_SECONDS, CHORD_AFTER_WIN, MAX_KNOCKS_PER_FRAME, clipGain, integratedLoudness, limit, makeBuffer, pickKnocks, planMusic, MIX_SR } from "./mix.ts";
import { squashAt } from "./paint.ts";
import { DEFAULT_LEAD_RULES, DEFAULT_RACE_RULES, computeLeadTimeline, judgeRace, leaderAt } from "./race.ts";
import { BALL_RACE_FIELD, hookLine } from "./racers.ts";
import { BALL_RACE_SEED, BALL_RACE_TOTAL_FRAMES } from "./seed.ts";
import { simulateRace, startOf } from "./sim.ts";
import { FINISH_ANCHOR, HOOK_SECONDS, buildStory, timelineFor } from "./story.ts";
import { traceFromJson, traceToJson, type RaceTrace } from "./trace.ts";

const HZ = 60;

/** Progress series (y, px) from piecewise-linear keyframes [t, y]. */
function series(keys: [number, number][], seconds: number): Float32Array {
  const n = Math.round(seconds * HZ) + 1;
  const out = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const t = k / HZ;
    let i = 0;
    while (i < keys.length - 2 && keys[i + 1][0] <= t) i++;
    const [t0, y0] = keys[i];
    const [t1, y1] = keys[i + 1];
    const u = Math.max(0, Math.min(1, (t - t0) / (t1 - t0)));
    out[k] = y0 + (y1 - y0) * u;
  }
  return out;
}

/** A tiny two-ball trace for the rules (positions only matter for the lead logic). */
function fakeTrace(ys: Float32Array[], finishes: { racer: number; t: number }[]): RaceTrace {
  return {
    seed: 0,
    sampleHz: HZ,
    slots: ys.map((_, i) => i),
    samples: ys[0].length,
    x: ys.map((y) => new Float32Array(y.length)),
    y: ys,
    a: ys.map((y) => new Float32Array(y.length)),
    contacts: [],
    finishes,
    dnf: [],
  };
}

describe("lead changes", () => {
  it("counts no change for the first clear leader, then dates a clear overtake to when it became clear", () => {
    const a = series([[0, 0], [10, 1000]], 10);
    // b falls level with a, then pulls 100 px clear from t = 6 on
    const b = series([[0, 0], [5, 500], [6, 700], [10, 1100]], 10);
    const lead = computeLeadTimeline([a, b], HZ, null, { margin: 60, dwell: 0.3 });
    assert.equal(lead.first?.racer, 1, "b is first clearly ahead");
    assert.equal(lead.changes.length, 0);
    const c = series([[0, 20], [4, 480], [10, 1000]], 10);
    const d = series([[0, 0], [5, 440], [7, 900], [10, 1300]], 10);
    const lead2 = computeLeadTimeline([c, d], HZ, null, { margin: 60, dwell: 0.3 });
    assert.equal(lead2.changes.length, 1);
    const change = lead2.changes[0];
    assert.equal(change.from, 0);
    assert.equal(change.to, 1);
    // d is 60 px ahead of c when 900 * (t - 5) / 2 + 440 - (480 + 520 * (t - 4) / 6) = 60
    const tClear = lead2.changes[0].t;
    const gap = (t: number) => d[Math.round(t * HZ)] - c[Math.round(t * HZ)];
    assert.ok(gap(tClear) >= 60 && gap(tClear - 2 / HZ) < 60, `change dated to the first clear sample (${tClear})`);
    assert.equal(leaderAt(lead2, tClear - 0.01), 0);
    assert.equal(leaderAt(lead2, tClear), 1);
  });

  it("ignores a bounce that is too short or too small", () => {
    const a = series([[0, 100], [10, 1100]], 10);
    // b pokes 80 px ahead for 0.2 s (shorter than the dwell), and later 40 px ahead for 2 s (less than the margin)
    const b = series([[0, 0], [3, 300], [3.05, 480], [3.25, 480], [3.3, 330], [6, 600], [6.2, 740], [8.2, 940], [8.4, 820], [10, 1000]], 10);
    const lead = computeLeadTimeline([a, b], HZ, null, { margin: 60, dwell: 0.3 });
    assert.equal(lead.first?.racer, 0);
    assert.equal(lead.changes.length, 0);
  });

  it("makes the first ball over the line the leader, with a lead change at the line if needed", () => {
    const a = series([[0, 100], [10, 1100]], 10);
    const b = series([[0, 0], [9.5, 1040], [10, 1110]], 10);
    const lead = computeLeadTimeline([a, b], HZ, { racer: 1, t: 9.9 }, DEFAULT_LEAD_RULES);
    assert.equal(lead.first?.racer, 0);
    assert.deepEqual(lead.changes.map((c) => [c.from, c.to, c.t]), [[0, 1, 9.9]]);
    assert.equal(lead.end, 9.9);
    const segs = lead.segments;
    assert.equal(segs[segs.length - 1].racer, 1);
    assert.equal(segs[segs.length - 1].t1, 9.9);
    for (let i = 1; i < segs.length; i++) assert.equal(segs[i].t0, segs[i - 1].t1, "segments are back to back");
  });
});

describe("race rules", () => {
  it("rejects a race with too few lead changes, a wide margin or an early last change", () => {
    const a = series([[0, 0], [40, 4000]], 41);
    const b = series([[0, 100], [40, 3900]], 41);
    const st = judgeRace(fakeTrace([a, b], [{ racer: 1, t: 38 }, { racer: 0, t: 39.2 }]));
    assert.equal(st.ok, false);
    assert.ok(st.why.some((w) => w.includes("lead changes")));
    assert.ok(st.why.some((w) => w.startsWith("margin")));
  });

  it("knows the winner and the order from the finish line, never from positions", () => {
    const a = series([[0, 0], [40, 4000]], 41);
    const b = series([[0, 100], [40, 3900]], 41);
    const st = judgeRace(fakeTrace([a, b], [{ racer: 1, t: 38 }, { racer: 0, t: 38.2 }]));
    assert.equal(st.winner, 1);
    assert.deepEqual(st.order, [1, 0]);
    assert.ok(Math.abs(st.margin - 0.2) < 1e-9);
  });
});

describe("the race in the video", () => {
  const course = buildCourse();
  const trace = simulateRace(BALL_RACE_SEED, { course });
  const st = judgeRace(trace);

  it("passes every rule: 3+ lead changes, the last in the final third, a finish within half a second", () => {
    assert.deepEqual(st.why, []);
    assert.ok(st.lead.changes.length >= DEFAULT_RACE_RULES.minLeadChanges);
    const last = st.lead.changes[st.lead.changes.length - 1];
    assert.ok(last.t >= (2 / 3) * st.raceSeconds);
    assert.ok(st.margin > 0 && st.margin <= 0.5);
  });

  it("has one winner and six distinct finishers in strictly increasing times", () => {
    assert.equal(trace.finishes.length, BALL_RACE_FIELD.racers.length);
    assert.equal(new Set(trace.finishes.map((f) => f.racer)).size, trace.finishes.length);
    for (let i = 1; i < trace.finishes.length; i++) assert.ok(trace.finishes[i].t > trace.finishes[i - 1].t);
    assert.equal(st.winner, trace.finishes[0].racer);
  });

  it("is deterministic and survives the JSON round trip", () => {
    const again = simulateRace(BALL_RACE_SEED, { course });
    assert.deepEqual(again.finishes, trace.finishes);
    const back = traceFromJson(traceToJson(trace));
    assert.deepEqual(back.finishes.map((f) => f.racer), trace.finishes.map((f) => f.racer));
    assert.ok(Math.abs(back.y[0][500] - trace.y[0][500]) <= 0.05);
  });

  it("keeps the camera on the course and parks it on the finish line", () => {
    const story = buildStory(trace, course);
    const park = course.finishY - FINISH_ANCHOR;
    for (const y of story.cameraY) assert.ok(y >= 0 && y <= park + 0.01, `camera ${y} past ${park}`);
    assert.ok(Math.abs(story.cameraY[story.sceneFrames - 1] - park) < 1);
    assert.equal(story.totalFrames, timelineFor(trace.finishes[0].t).totalFrames);
    assert.equal(story.totalFrames, BALL_RACE_TOTAL_FRAMES, "the Studio default length matches the race");
    const seconds = story.totalFrames / 30;
    assert.ok(seconds >= 45 && seconds <= 60, `${seconds} s`);
  });

  it("plans the music by the leader: resumes each theme, crossfades with equal power, lands the final chord", () => {
    const story = buildStory(trace, course);
    const cues = BALL_RACE_FIELD.racers.map((r) => r.theme);
    const clips = planMusic(story, cues, story.totalFrames / 30);
    const themes = clips.filter((c) => c.kind === "theme");
    assert.equal(themes.length, story.lead.segments.length);
    // a racer's next clip starts where its previous one ended in the recording
    const head = cues.map((c) => c.bodyStart);
    for (const c of themes) {
      assert.ok(Math.abs(c.src0 - head[c.racer]) < 1e-9);
      head[c.racer] += c.t1 - c.t0;
    }
    for (const ch of story.lead.changes.slice(0, -1)) {
      const t = HOOK_SECONDS + ch.t;
      const out = themes.find((c) => c.racer === ch.from && Math.abs(c.t1 - (t + CROSSFADE_SECONDS / 2)) < 1e-9);
      const inn = themes.find((c) => c.racer === ch.to && Math.abs(c.t0 - (t - CROSSFADE_SECONDS / 2)) < 1e-9);
      assert.ok(out && inn, `clips meet at ${t}`);
      const g = clipGain(out, t) ** 2 + clipGain(inn, t) ** 2;
      assert.ok(Math.abs(g - 1) < 1e-6, "equal power at the middle of the crossfade");
    }
    const perFrame = new Map<number, number>();
    for (const k of pickKnocks(story)) {
      const f = Math.floor((HOOK_SECONDS + k.t) * 30);
      perFrame.set(f, (perFrame.get(f) ?? 0) + 1);
    }
    assert.ok(Math.max(...perFrame.values()) <= MAX_KNOCKS_PER_FRAME, "bounce sounds stay sparse");
    const fin = clips.find((c) => c.kind === "finale");
    assert.ok(fin);
    assert.equal(fin.racer, story.winner);
    const chordAt = HOOK_SECONDS + story.finishT[story.winner] + CHORD_AFTER_WIN;
    assert.ok(Math.abs(fin.src0 + (chordAt - fin.t0) - cues[story.winner].finalChord) < 1e-9);
  });
});

describe("start", () => {
  it("puts every racer in exactly one gate slot, the seed deciding the order", () => {
    const a = startOf(7, 6, 36);
    assert.deepEqual([...a.slots].sort(), [0, 1, 2, 3, 4, 5]);
    assert.ok(a.offsets.every((o) => Math.abs(o) <= 36));
    assert.notDeepEqual(startOf(8, 6, 36).slots, a.slots);
  });
});

describe("course", () => {
  it("never lets a spinning paddle pinch a ball against a wall", () => {
    for (const o of buildCourse().obstacles) {
      if (o.kind !== "paddle") continue;
      assert.ok(o.x - o.len / 2 - COURSE_L > 2 * BALL_R, `paddle at ${o.x},${o.y} too close to the left wall`);
      assert.ok(COURSE_R - (o.x + o.len / 2) > 2 * BALL_R, `paddle at ${o.x},${o.y} too close to the right wall`);
    }
  });
});

describe("squash", () => {
  it("is zero without contacts, squashes on a hard hit and settles", () => {
    assert.equal(squashAt([], 1).s, 0);
    const hit = [{ t: 1, racer: 0, other: -1, obstacle: 3, speed: 2400, nx: 0, ny: 1 }];
    const now = squashAt(hit, 1);
    assert.ok(now.s > 0.15 && now.ny === 1);
    assert.ok(Math.abs(squashAt(hit, 1.4).s) < 0.01);
    assert.ok(squashAt([{ ...hit[0], speed: 100 }], 1).s < now.s);
  });
});

describe("soundtrack tools", () => {
  it("measures a full-scale 997 Hz stereo sine near 0 LUFS and limits peaks to the ceiling", () => {
    const b = makeBuffer(3);
    for (let i = 0; i < b.left.length; i++) {
      const v = Math.sin((2 * Math.PI * 997 * i) / MIX_SR);
      b.left[i] = v;
      b.right[i] = v;
    }
    const lufs = integratedLoudness(b);
    assert.ok(Math.abs(lufs - 0) < 0.6, `stereo full-scale sine ${lufs}`);
    for (let i = 0; i < b.left.length; i++) {
      b.left[i] *= 1.5;
      b.right[i] *= 1.5;
    }
    limit(b, 0.84);
    let peak = 0;
    for (let i = 0; i < b.left.length; i++) peak = Math.max(peak, Math.abs(b.left[i]));
    assert.ok(peak <= 0.8400001, `peak ${peak}`);
  });
});

describe("racers", () => {
  it("lists six named, coloured racers with public-domain or CC0 themes and no machine paths", () => {
    const racers = BALL_RACE_FIELD.racers;
    assert.equal(racers.length, 6);
    assert.equal(new Set(racers.map((r) => r.name)).size, 6);
    assert.equal(new Set(racers.map((r) => r.color)).size, 6);
    assert.equal(new Set(racers.map((r) => r.theme.file)).size, 6);
    for (const r of racers) {
      assert.ok(r.theme.licence === "public-domain" || r.theme.licence === "cc0");
      assert.ok(!/^\/|^[A-Za-z]:\\|\/home\/|\\Users\\/.test(r.theme.file), r.theme.file);
      assert.match(r.theme.sha1, /^[0-9a-f]{40}$/);
      assert.ok(r.theme.bodyStart >= 0 && r.theme.bodyStart < r.theme.finalChord);
    }
    assert.equal(hookLine(), "6 languages. 1 winner.");
  });
});

/** A do-nothing 2D context that remembers the font of every text it is asked to draw. */
function mockContext(): { ctx: CanvasRenderingContext2D; sizes: number[]; texts: string[] } {
  const sizes: number[] = [];
  const texts: string[] = [];
  let font = "10px sans-serif";
  const gradient = { addColorStop: () => undefined };
  const target: Record<string, unknown> = {
    measureText: (s: string) => ({ width: s.length * (Number(/(\d+)px/.exec(font)?.[1] ?? 10) * 0.56) }),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    fillText: (s: string) => {
      sizes.push(Number(/(\d+)px/.exec(font)?.[1] ?? 0));
      texts.push(s);
    },
  };
  const ctx = new Proxy(target, {
    get: (t, k: string) => (k in t ? t[k] : k === "font" ? font : () => undefined),
    set: (t, k: string, v) => {
      if (k === "font") font = v;
      else t[k] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, sizes, texts };
}

describe("painter", () => {
  it("paints every frame of the video, with no text under 30 px", async () => {
    const { paintBallRace, MIN_TEXT_PX } = await import("./paint.ts");
    const course = buildCourse();
    const story = buildStory(simulateRace(BALL_RACE_SEED, { course }), course);
    const { ctx, sizes, texts } = mockContext();
    for (let f = 0; f < story.totalFrames; f++) paintBallRace(ctx, story, BALL_RACE_FIELD, f);
    assert.ok(sizes.length > 1000);
    const small = sizes.filter((s) => s < MIN_TEXT_PX);
    assert.equal(small.length, 0, `text under ${MIN_TEXT_PX} px: ${small.slice(0, 5).join(", ")}`);
    assert.ok(texts.includes("pick yours now."));
    assert.ok(texts.includes("just physics, pure luck"));
  });
});
