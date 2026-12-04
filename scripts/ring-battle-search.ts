/**
 * Parallel seed search for the ring battle (worker threads). Every seed is simulated for real and judged by
 * src/ring-battle/score.ts; the ones that pass every rule are ranked by score (which never looks at who wins).
 *
 * As a module: searchBattleSeeds({ params, cues, rules, from, count, workers }) -> ranked passing seeds.
 * As a CLI (for exploring): node --import tsx scripts/ring-battle-search.ts <job.json> [found.json]
 *   job.json: { "params": {...BattleParams}, "cues": {...TakeCues}, "rules"?: {...}, "from": 1, "count": 100000 }
 *   Every finished chunk is appended to <found.json>.chunks.jsonl at once, so a long search that is stopped keeps
 *   what it found.
 */
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import type { TakeCues } from "../src/ring-escape-3/search.ts";
import { battleStopRule, DEFAULT_BATTLE_RULES, scoreBattle, type BattleRules, type BattleScore } from "../src/ring-battle/score.ts";
import { simulateBattle, type BattleParams } from "../src/ring-battle/sim.ts";

export type BattleJob = { params: BattleParams; cues: TakeCues; rules?: Partial<BattleRules>; from: number; count: number; workers?: number };
export type BattleFound = { seed: number; s: BattleScore };
export type BattleSearchResult = { found: BattleFound[]; searched: number; seconds: number; failures: Record<string, number> };

type WorkerIn = { params: BattleParams; cues: TakeCues; rules: BattleRules; from: number; to: number };
type WorkerOut = { found: BattleFound[]; searched: number; failures: Record<string, number> };

/** Failure reasons with the numbers taken out, for a summary of why seeds were turned down. */
export const reasonKey = (why: string): string => why.replace(/[-+]?\d[\d,]*(\.\d+)?/g, "#");

function runRange(job: WorkerIn): WorkerOut {
  const frames = Math.ceil(job.cues.sceneSec * job.params.fps);
  const found: BattleFound[] = [];
  const failures: Record<string, number> = {};
  for (let seed = job.from; seed < job.to; seed++) {
    // the stop rule keeps a running score, so each simulation gets its own
    const stopIf = battleStopRule(job.cues, job.rules, job.params);
    const s = scoreBattle(simulateBattle(job.params, seed, frames, { keepFrames: false, stopIf }), job.cues, job.rules);
    if (s.ok) found.push({ seed, s });
    else for (const w of s.why) failures[reasonKey(w)] = (failures[reasonKey(w)] ?? 0) + 1;
  }
  return { found, searched: job.to - job.from, failures };
}

if (!isMainThread && workerData?.ringBattleSearch) {
  parentPort?.postMessage(runRange(workerData.job as WorkerIn));
}

export const rankFound = (a: BattleFound, b: BattleFound): number => b.s.score - a.s.score || a.seed - b.seed;

export async function searchBattleSeeds(
  job: BattleJob,
  onProgress?: (done: number, total: number, found: number) => void,
  onChunk?: (chunk: { from: number; to: number; found: BattleFound[] }) => void,
): Promise<BattleSearchResult> {
  const rules: BattleRules = { ...DEFAULT_BATTLE_RULES, ...job.rules };
  const workers = Math.max(1, Math.min(job.workers ?? Math.max(1, availableParallelism() - 2), 32));
  const t0 = Date.now();
  const chunk = Math.max(200, Math.ceil(job.count / (workers * 8)));
  const ranges: [number, number][] = [];
  for (let a = job.from; a < job.from + job.count; a += chunk) ranges.push([a, Math.min(job.from + job.count, a + chunk)]);
  const found: BattleFound[] = [];
  const failures: Record<string, number> = {};
  let searched = 0;
  let next = 0;
  const self = fileURLToPath(import.meta.url);
  await Promise.all(
    Array.from({ length: Math.min(workers, ranges.length) }, async () => {
      while (next < ranges.length) {
        const [from, to] = ranges[next++];
        const out = await new Promise<WorkerOut>((res, rej) => {
          const w = new Worker(self, {
            workerData: { ringBattleSearch: true, job: { params: job.params, cues: job.cues, rules, from, to } satisfies WorkerIn },
            execArgv: ["--import", "tsx"],
          });
          w.once("message", (m: WorkerOut) => res(m));
          w.once("error", rej);
          w.once("exit", (code) => code !== 0 && rej(new Error(`search worker exited with ${code}`)));
        });
        found.push(...out.found);
        onChunk?.({ from, to, found: out.found });
        searched += out.searched;
        for (const [k, v] of Object.entries(out.failures)) failures[k] = (failures[k] ?? 0) + v;
        onProgress?.(searched, job.count, found.length);
      }
    }),
  );
  found.sort(rankFound);
  return { found, searched, seconds: (Date.now() - t0) / 1000, failures };
}

export function describeBattle({ seed, s }: BattleFound, names: readonly string[] = ["ball 0", "ball 1", "ball 2"]): string {
  const name = (i: number) => names[i] ?? `ball ${i}`;
  return (
    `seed ${seed}: score ${s.score.toFixed(3)}; ${s.final.map((v, i) => `${name(i)} ${v}`).join(", ")}; ` +
    `${s.winner >= 0 ? `${name(s.winner)} wins by ${s.margin}` : "tie"}; ${s.leadChanges.length} lead changes (${s.lateLeadChanges} in the last third, last at ${s.lastLeadChange.toFixed(2)} s); ` +
    `final escape ${(s.hitError * 1000).toFixed(0)} ms from the chord; first escape ${s.firstEscape.toFixed(2)} s; ${s.earlyEscapes} early escapes; ` +
    `biggest burst ${s.biggest ? `${s.biggest.count} by ${name(s.biggest.ball)} at ${s.biggest.start.toFixed(2)} s` : "none"}`
  );
}

const isMain = isMainThread && Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const job = JSON.parse(readFileSync(process.argv[2], "utf8")) as BattleJob;
  const chunks = process.argv[3] ? `${process.argv[3]}.chunks.jsonl` : null;
  const r = await searchBattleSeeds(
    job,
    (d, t, f) => process.stderr.write(`\r${d}/${t} seeds, ${f} pass`),
    (c) => chunks && appendFileSync(chunks, JSON.stringify(c) + "\n"),
  );
  process.stderr.write("\n");
  console.log(`${r.searched} seeds in ${r.seconds.toFixed(1)} s, ${r.found.length} pass every rule`);
  const fails = Object.entries(r.failures).sort((a, b) => b[1] - a[1]);
  for (const [k, v] of fails.slice(0, 8)) console.log(`  ${v} x ${k}`);
  for (const f of r.found.slice(0, 12)) console.log(describeBattle(f));
  if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(r.found.slice(0, 200), null, 1));
}
