/**
 * Writes the exact escape times of the RingEscape run as plain text, so a licensed song can be lined up
 * with the biggest run inside Instagram or TikTok. Times are seconds from the first frame of the clip.
 *
 *   node --import tsx scripts/ring-escape-times.ts [output.txt]
 */
import { writeFileSync } from "node:fs";
import { BALL_SPEED, N_RINGS, RING_SEED, SCENE_SECONDS, escapeRuns, simulateRings } from "../src/ring-escape/sim.ts";
import { planMusic, QUIET_GAIN, EASE_SECONDS } from "../src/ring-escape/audio.ts";

export function escapeTimesText(): string {
  const trace = simulateRings();
  const runs = escapeRuns(trace.escapes);
  const big = runs.reduce((a, b) => (b.count > a.count ? b : a));
  const plan = planMusic(trace);
  const lines: string[] = [];
  const mmss = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(3).padStart(6, "0")}`;
  lines.push("RING ESCAPE: exact escape times (seconds from the first frame of the clip, 30 fps)");
  lines.push(`seed ${RING_SEED}, ${N_RINGS} rings, ball speed ${BALL_SPEED} units/s, scene ${SCENE_SECONDS} s + 3 s end card`);
  lines.push(`${trace.escapes.length} escapes in ${runs.length} runs; rings left at the end: ${N_RINGS - trace.escapes.length}`);
  lines.push("");
  lines.push(`BIGGEST RUN: ${big.count} rings from ${big.start.toFixed(3)} s to ${big.end.toFixed(3)} s (${mmss(big.start)}).`);
  lines.push(`To line up a song: put the song's loudest moment (its drop or chorus) at ${big.start.toFixed(2)} s in the clip.`);
  lines.push(`Volume rule used in the own-music version: ${Math.round(QUIET_GAIN * 100)}% inside a ring, 100% at each escape, easing back over ${EASE_SECONDS} s.`);
  lines.push(`(own-music version: bar length ${plan.barSeconds.toFixed(3)} s, climax downbeat at ${plan.climaxT.toFixed(3)} s)`);
  lines.push("");
  lines.push("RUNS (escapes less than 0.35 s apart)");
  lines.push("start_s   end_s     rings  rings_left_after");
  let done = 0;
  for (const r of runs) {
    done += r.count;
    lines.push(`${r.start.toFixed(3).padStart(7)}  ${r.end.toFixed(3).padStart(7)}  ${String(r.count).padStart(5)}  ${String(N_RINGS - done).padStart(6)}`);
  }
  lines.push("");
  lines.push("EVERY ESCAPE");
  lines.push("n     time_s    ring_from_centre  rings_left_after");
  trace.escapes.forEach((e, i) => {
    lines.push(`${String(i + 1).padStart(4)}  ${e.t.toFixed(4).padStart(8)}  ${String(e.ring + 1).padStart(6)}            ${String(N_RINGS - i - 1).padStart(6)}`);
  });
  return lines.join("\n") + "\n";
}

const isMain = process.argv[1]?.endsWith("ring-escape-times.ts");
if (isMain) {
  const text = escapeTimesText();
  const out = process.argv[2];
  if (out) writeFileSync(out, text);
  else process.stdout.write(text);
}
