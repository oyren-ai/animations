import assert from "node:assert/strict";
import test from "node:test";
import { SAMPLE_RATE, SAMPLES_PER_FRAME } from "../audio.ts";
import { OYREN_END_CARD_FRAMES } from "../brand/OyrenBrand.tsx";
import { VIDEO } from "../settings.ts";
import { scheduleContestSounds, synthesizeContestWav } from "./audio.ts";
import { CONTEST_DEFINITIONS, simulateContestDefinition } from "./definitions.ts";
import {
  CONTEST_SAFE,
  MIN_MEANINGFUL_FONT_PX,
  paintContestFrame,
  type ContestUiBox,
} from "./paint.ts";
import { analyzeContest, CONTEST_HOLD_FRAMES, scoreContestArc, simulateContest } from "./sim.ts";

function makeMockCanvasContext(): CanvasRenderingContext2D {
  let currentFont = '600 30px "Inter Variable"';
  const gradientStub = { addColorStop() {} };
  const target: Record<string, unknown> = {
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    miterLimit: 10,
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    textAlign: "left",
    textBaseline: "alphabetic",
    get font() {
      return currentFont;
    },
    set font(v: string) {
      currentFont = v;
    },
    measureText(str: string) {
      const match = /(\d+(?:\.\d+)?)px/.exec(currentFont);
      const size = match ? Number(match[1]) : 30;
      const width = str.length * size * 0.52;
      return {
        width,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: width,
        actualBoundingBoxAscent: size * 0.76,
        actualBoundingBoxDescent: size * 0.22,
      };
    },
    createRadialGradient: () => gradientStub,
    createLinearGradient: () => gradientStub,
  };
  return new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) return obj[prop as string];
      return () => {};
    },
    set(obj, prop, val) {
      obj[prop as string] = val;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

function readStereoPcm(wav: Buffer): { left: Float32Array; right: Float32Array } {
  const frames = (wav.length - 44) / 4;
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    left[i] = wav.readInt16LE(44 + i * 4) / 32767;
    right[i] = wav.readInt16LE(44 + i * 4 + 2) / 32767;
  }
  return { left, right };
}

function rms(x: Float32Array, from = 0, to = x.length): number {
  let sum = 0;
  for (let i = from; i < to; i++) sum += x[i] * x[i];
  return Math.sqrt(sum / Math.max(1, to - from));
}

test("contest definitions obey fairness, disclaimer, plain-shape, and sport-wording rules", () => {
  assert.equal(CONTEST_DEFINITIONS.length, 3);

  const lang = CONTEST_DEFINITIONS.find((d) => d.series === "languages");
  const agents = CONTEST_DEFINITIONS.find((d) => d.series === "agents");
  const countries = CONTEST_DEFINITIONS.find((d) => d.series === "countries");
  assert.ok(lang && agents && countries);

  // Explicit chance disclaimers required on every clip.
  assert.equal(lang.disclaimer, "a random simulation, not a benchmark");
  assert.equal(agents.disclaimer, "a random simulation, not a benchmark");
  assert.equal(countries.disclaimer, "a random simulation, just for fun");

  // Coding agents & Countries must have 100% identical numbers and rules across every team.
  for (const def of [agents, countries]) {
    assert.equal(def.equalRules, true);
    const first = def.teams[0].trait;
    for (const team of def.teams) {
      assert.deepEqual(team.trait, first, `${def.id}: ${team.name} trait differs from equal rules`);
    }
  }

  // Coding agents exact required 6-team roster, plain shapes only (no flags/logos).
  assert.deepEqual(
    agents.teams.map((t) => t.name),
    ["Claude Code", "Codex", "Cursor", "Gemini CLI", "opencode", "GitHub Copilot"],
  );
  for (const team of agents.teams) {
    assert.equal(team.shape, "circle");
    assert.equal(team.flag, undefined);
  }

  // Programming languages: every team has a plain shape (no flag/logo) and a 2-3 word visible trait label.
  for (const team of lang.teams) {
    assert.notEqual(team.shape, "flag");
    assert.equal(team.flag, undefined);
    assert.ok(team.traitLabel && team.traitLabel.split(/\s+/).length >= 2 && team.traitLabel.split(/\s+/).length <= 3);
  }

  // Countries: 8 flags, unique ids, zero war/conflict wording.
  assert.equal(countries.teams.length, 8);
  const flagIds = new Set(countries.teams.map((t) => t.flag));
  assert.equal(flagIds.size, 8);
  const bannedWarWords = /\b(war|battle|kill|conquer|invade|army|attack|destroy|border)\b/i;
  assert.ok(!bannedWarWords.test(countries.hookTitle));
  assert.ok(!bannedWarWords.test(countries.disclaimer));
});

test("every contest is bit-identical on deterministic replay and changes on a different seed", () => {
  for (const def of CONTEST_DEFINITIONS) {
    const a = simulateContestDefinition(def.slug);
    const b = simulateContest(def, { record: true, cacheKeySuffix: "replay" });
    assert.notEqual(a, b);
    assert.equal(a.winFrame, b.winFrame);
    assert.equal(a.totalFrames, b.totalFrames);
    assert.equal(a.winner, b.winner);
    assert.deepEqual(a.events, b.events);
    assert.deepEqual(a.eliminations, b.eliminations);
    assert.deepEqual(a.counts, b.counts);
    assert.deepEqual(a.x, b.x);
    assert.deepEqual(a.y, b.y);
    assert.deepEqual(a.team, b.team);

    const other = simulateContest(def, { record: false, seedOverride: def.seed + 1 });
    assert.notDeepEqual(other.events, a.events);
  }
});

test("every contest meets 30..45 s total duration, non-overlapping spawn, dramatic arc, and single winner", () => {
  for (const def of CONTEST_DEFINITIONS) {
    const trace = simulateContestDefinition(def.slug);
    const metrics = analyzeContest(trace);
    const { ok } = scoreContestArc(trace, metrics, def.arc);
    assert.ok(trace.finished, `${def.id}: did not finish`);
    assert.ok(ok, `${def.id}: arc criteria failed: ${JSON.stringify(metrics)}`);
    assert.equal(trace.totalFrames, trace.winFrame + CONTEST_HOLD_FRAMES);

    const fullClipSec = (trace.totalFrames + OYREN_END_CARD_FRAMES) / VIDEO.fps;
    assert.ok(
      fullClipSec >= 30 && fullClipSec <= 45,
      `${def.id}: total duration ${fullClipSec.toFixed(2)}s outside 30..45s`,
    );

    // Every team except the winner is cleanly eliminated before or at winFrame.
    assert.equal(trace.eliminations.length, def.teams.length - 1);
    for (let f = trace.winFrame; f < trace.totalFrames; f++) {
      for (let k = 0; k < def.teams.length; k++) {
        const c = trace.counts[f * def.teams.length + k];
        if (k === trace.winner) assert.ok(c > 0, `${def.id}: winner count dropped to 0`);
        else assert.equal(c, 0, `${def.id}: non-winner still alive during hold`);
      }
    }

    // Zero initial overlaps between sprites at frame 0.
    const active0: number[] = [];
    for (let i = 0; i < trace.maxSlots; i++) if (trace.team[i] !== 255) active0.push(i);
    for (let a = 0; a < active0.length; a++) {
      for (let b = a + 1; b < active0.length; b++) {
        const ia = active0[a];
        const ib = active0[b];
        const d = Math.hypot(trace.x[ia] - trace.x[ib], trace.y[ia] - trace.y[ib]);
        assert.ok(d >= 1.9 * def.baseRadius, `${def.id}: frame-0 overlap (${d.toFixed(1)} px)`);
      }
    }

    // Languages clip visibly triggers both Rust shield cracks and Go twin splits!
    if (def.series === "languages") {
      assert.ok(
        trace.events.some((e) => e.kind === "shield-crack"),
        "Languages clip must exhibit Rust 2-hit shield-crack events",
      );
      assert.ok(
        trace.events.some((e) => e.kind === "split"),
        "Languages clip must exhibit Go twin-split events",
      );
    }
  }
});

test("phone legibility & safe framing: zero meaningful text under 30 px and eliminated teams visibly drop off", () => {
  const ctx = makeMockCanvasContext();
  for (const def of CONTEST_DEFINITIONS) {
    const trace = simulateContestDefinition(def.slug);
    const firstElim = trace.eliminations[0];
    assert.ok(firstElim, `${def.id}: expected eliminations`);
    const sampleFrames = [
      0,
      Math.min(trace.winFrame - 1, firstElim.frame + 6),
      Math.min(trace.winFrame - 1, firstElim.frame + 60),
      Math.floor(trace.winFrame * 0.65),
      trace.winFrame - 1,
      trace.winFrame + 20,
      trace.totalFrames - 1,
    ];

    for (const f of sampleFrames) {
      const boxes: ContestUiBox[] = paintContestFrame(ctx, def, trace, f);
      for (const box of boxes) {
        assert.ok(
          box.left >= CONTEST_SAFE.left - 0.5 &&
            box.right <= CONTEST_SAFE.right + 0.5 &&
            box.top >= CONTEST_SAFE.top - 0.5 &&
            box.bottom <= CONTEST_SAFE.bottom + 0.5,
          `${def.id} f${f}: box escaped safe zone: ${JSON.stringify(box)}`,
        );
        if (box.meaningful && box.fontSize !== undefined) {
          assert.ok(
            box.fontSize >= MIN_MEANINGFUL_FONT_PX,
            `${def.id} f${f}: meaningful text "${box.label}" at ${box.fontSize}px (< ${MIN_MEANINGFUL_FONT_PX}px)`,
          );
        }
      }
      assert.ok(boxes.some((b) => b.label === def.hookTitle), `${def.id} f${f}: missing hook title`);
      assert.ok(boxes.some((b) => b.label === def.disclaimer), `${def.id} f${f}: missing disclaimer`);
      assert.ok(boxes.some((b) => b.label === "bar"), `${def.id} f${f}: missing live share bar`);
    }

    // Verify eliminated team visibly drops completely off the active roster once OUT flash ends (> 36 frames).
    const droppedName = def.teams[firstElim.team].name;
    const afterDropFrame = Math.min(trace.totalFrames - 1, firstElim.frame + 45);
    const boxesAfterDrop = paintContestFrame(ctx, def, trace, afterDropFrame);
    assert.ok(
      !boxesAfterDrop.some((b) => b.label === droppedName),
      `${def.id}: eliminated team "${droppedName}" remained in active roster at frame ${afterDropFrame}`,
    );

    // Winner card appears from winFrame onward, never before.
    const expectedWin = `${def.teams[trace.winner].name.toUpperCase()} WINS`;
    const beforeBoxes = paintContestFrame(ctx, def, trace, trace.winFrame - 1);
    assert.ok(!beforeBoxes.some((b) => b.label === expectedWin));
    const afterBoxes = paintContestFrame(ctx, def, trace, trace.winFrame + 15);
    assert.ok(afterBoxes.some((b) => b.label === expectedWin));
  }
});

test("contest stereo WAV audio is deterministic, bounded, cause-driven, and fades cleanly under the end card", () => {
  for (const def of CONTEST_DEFINITIONS) {
    const trace = simulateContestDefinition(def.slug);
    const res = synthesizeContestWav(trace, def);
    const replay = synthesizeContestWav(trace, def);
    assert.deepEqual(res.wav, replay.wav, `${def.id}: WAV not deterministic`);

    const expectedSamples = (trace.totalFrames + OYREN_END_CARD_FRAMES) * SAMPLES_PER_FRAME;
    assert.equal(res.wav.length, 44 + expectedSamples * 4, `${def.id}: stereo PCM16 byte length`);
    assert.equal(res.wav.readUInt16LE(22), 2, "stereo");
    assert.equal(res.wav.readUInt32LE(24), SAMPLE_RATE);

    const triggers = scheduleContestSounds(trace);
    assert.ok(triggers.length > 20, `${def.id}: expected audible stream of clash sounds`);
    assert.ok(triggers.every((t) => trace.events[t.eventIndex].frame === t.frame));

    const { left, right } = readStereoPcm(res.wav);
    let peak = 0;
    for (let i = 0; i < left.length; i++) {
      peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
    }
    assert.ok(peak > 0.45 && peak < 0.92, `${def.id}: peak ${peak.toFixed(3)}`);

    // Active scene carries continuous sound; final 0.5 s of 3 s repository end card is silent.
    const sceneEnd = trace.totalFrames * SAMPLES_PER_FRAME;
    const midRms = rms(left, Math.floor(sceneEnd * 0.25), Math.floor(sceneEnd * 0.75));
    assert.ok(midRms > 0.035 && midRms < 0.22, `${def.id}: active rms ${midRms.toFixed(4)}`);

    const tailSilenceStart = left.length - Math.round(0.5 * SAMPLE_RATE);
    const tailRms = Math.max(rms(left, tailSilenceStart, left.length), rms(right, tailSilenceStart, right.length));
    assert.ok(tailRms < 0.001, `${def.id}: end-card tail did not fade cleanly (rms=${tailRms})`);
  }
});
