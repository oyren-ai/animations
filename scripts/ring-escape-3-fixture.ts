/**
 * Writes a synthetic stand-in track (see src/ring-escape-3/fixture.ts) as a 48 kHz WAV, to exercise the render
 * command and its presets end to end without any real recording:
 *   node --import tsx scripts/ring-escape-3-fixture.ts <out.wav> [soft|loud] [seconds]
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { encodeStereoPcm16WavBytes } from "../src/shared/wav.ts";
import { makeFixture, type FixtureKind } from "../src/ring-escape-3/fixture.ts";

const [out, kindArg = "soft", secondsArg] = process.argv.slice(2);
if (!out) {
  console.error("usage: node --import tsx scripts/ring-escape-3-fixture.ts <out.wav> [soft|loud] [seconds]");
  process.exit(2);
}
const kind = (kindArg === "loud" ? "loud" : "soft") as FixtureKind;
const { pcm, truth } = makeFixture(kind, { seconds: secondsArg ? Number(secondsArg) : kind === "soft" ? 62 : 56 });
writeFileSync(resolve(out), encodeStereoPcm16WavBytes(pcm.left, pcm.right, pcm.sampleRate));
console.log(`wrote ${resolve(out)}: synthetic ${kind} stand-in, ${(pcm.left.length / pcm.sampleRate).toFixed(1)} s; expected final chord at ${truth.resolution.toFixed(2)} s, end ${truth.lastChordEnd.toFixed(2)} s`);
