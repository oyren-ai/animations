import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCourse } from "../src/ball-race/course.ts";
import { BALL_RACE_SEED } from "../src/ball-race/seed.ts";
import { simulateRace } from "../src/ball-race/sim.ts";
import { RACE_FPS, buildStory } from "../src/ball-race/story.ts";

describe("ball-race contact sheet", () => {
  it("picks twelve distinct moments inside the video: the hook first, the end card last", async () => {
    // importing the command runs nothing: main() only acts when argv names a sub-command
    const { sheetMoments } = await import("./ball-race.ts");
    const course = buildCourse();
    const story = buildStory(simulateRace(BALL_RACE_SEED, { course }), course);
    const seconds = story.totalFrames / RACE_FPS;
    const t = sheetMoments(story, seconds);
    assert.equal(t.length, 12);
    for (let i = 1; i < t.length; i++) assert.ok(t[i] > t[i - 1], "sorted and distinct");
    assert.ok(t[0] < 1 && t[t.length - 1] < seconds && t[t.length - 1] > story.sceneFrames / RACE_FPS);
  });
});
