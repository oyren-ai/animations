// Monte Carlo balance check + deterministic seed finder for src/contests/definitions.ts.
// Usage: node --import tsx scripts/tune-contests.ts [slug|all] [count=200] [startSeed]
import { CONTEST_DEFINITIONS, getContestDefinition } from "../src/contests/definitions.ts";
import { analyzeContest, CONTEST_FPS, scoreContestArc, simulateContest } from "../src/contests/sim.ts";
import type { ContestSlug } from "../src/contests/types.ts";

const [slugArg = "all", countArg = "240", startArg] = process.argv.slice(2);
const sampleCount = Number(countArg);
const targets =
  slugArg === "all"
    ? CONTEST_DEFINITIONS
    : [getContestDefinition(slugArg as ContestSlug)];

for (const def of targets) {
  const startSeed = startArg ? Number(startArg) : def.seed;
  const wins = new Int32Array(def.teams.length);
  let finishedCount = 0;
  let totalWinSec = 0;
  let totalFirstSec = 0;
  const rows: { seed: number; score: number; line: string }[] = [];

  for (let i = 0; i < sampleCount; i++) {
    const seed = startSeed + i;
    const trace = simulateContest(def, { record: false, seedOverride: seed });
    const metrics = analyzeContest(trace);
    totalFirstSec += metrics.firstContactSec;
    if (trace.finished) {
      finishedCount++;
      wins[trace.winner]++;
      totalWinSec += metrics.winSeconds;
    }
    const { ok, score } = scoreContestArc(trace, metrics, def.arc);
    if (ok) {
      const elims = trace.eliminations
        .map((e) => `${def.teams[e.team].shortTag}@${(e.frame / CONTEST_FPS).toFixed(1)}s`)
        .join(", ");
      rows.push({
        seed,
        score,
        line:
          `  seed ${seed}  score=${score.toFixed(2)}  winner=${def.teams[trace.winner].name}  ` +
          `win=${metrics.winSeconds.toFixed(1)}s (total ${(metrics.totalWithEndCardSeconds).toFixed(1)}s)  ` +
          `first=${metrics.firstContactSec.toFixed(2)}s  leads=${metrics.leadChanges}  ` +
          `low=${(metrics.winnerMinShare * 100).toFixed(1)}%@${(metrics.winnerMinFrame / CONTEST_FPS).toFixed(1)}s  ` +
          `final2=${metrics.finalTwoDurationSec.toFixed(1)}s  elims=[${elims}]`,
      });
    }
  }

  console.log(`\n=== ${def.id} (${def.slug}) — ${sampleCount} seeds from ${startSeed} ===`);
  console.log(
    `Finished: ${finishedCount}/${sampleCount}  avgWin=${(totalWinSec / Math.max(1, finishedCount)).toFixed(1)}s  ` +
      `avgFirstContact=${(totalFirstSec / sampleCount).toFixed(2)}s  arcOK=${rows.length}`,
  );
  console.log(
    "Win distribution: " +
      def.teams
        .map((t, k) => `${t.name}=${wins[k]} (${((100 * wins[k]) / Math.max(1, finishedCount)).toFixed(1)}%)`)
        .join(" | "),
  );
  rows.sort((a, b) => b.score - a.score || a.seed - b.seed);
  console.log("Top seeds:");
  for (const r of rows.slice(0, 8)) console.log(r.line);
}
