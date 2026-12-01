/**
 * Parallel seed search for the ring escape, version 3 (worker threads). Every seed is simulated for real
 * and scored by src/ring-escape-3/search.ts; the ones that pass every rule are ranked by score.
 *
 * As a module: searchSeeds({ field, cues, rules, from, count, workers }) -> ranked passing seeds.
 * As a CLI (for exploring): node --import tsx scripts/ring-escape-3-search.ts <job.json>
 *   job.json: { "field": {...FieldParams}, "cues": {...TakeCues}, "rules"?: {...}, "from": 1, "count": 100000 }
 */
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { DEFAULT_RULES, scoreTake, stopRule, type SearchRules, type TakeCues, type TakeScore } from "../src/ring-escape-3/search.ts";
import { simulateField, type FieldParams } from "../src/ring-escape-3/sim.ts";

export type SearchJob = { field: FieldParams; cues: TakeCues; rules?: Partial<SearchRules>; from: number; count: number; workers?: number };
export type Found = { seed: number; s: TakeScore };
export type SearchResult = { found: Found[]; searched: number; seconds: number; failures: Record<string, number> };

type WorkerIn = { field: FieldParams; cues: TakeCues; rules: SearchRules; from: number; to: number };
type WorkerOut = { found: Found[]; searched: number; failures: Record<string, number> };

/** Failure reasons with the numbers taken out, for a summary of why seeds were turned down. */
export const reasonKey = (why: string): string => why.replace(/[-+]?\d[\d,]*(\.\d+)?/g, "#");

function runRange(job: WorkerIn): WorkerOut {
  const frames = Math.ceil(job.cues.sceneSec * job.field.fps);
  const found: Found[] = [];
  const failures: Record<string, number> = {};
  const stop = stopRule(job.cues, job.rules, job.field);
  for (let seed = job.from; seed < job.to; seed++) {
    const s = scoreTake(simulateField(job.field, seed, frames, true, stop), job.cues, job.rules);
    if (s.ok) found.push({ seed, s });
    else for (const w of s.why) failures[reasonKey(w)] = (failures[reasonKey(w)] ?? 0) + 1;
  }
  return { found, searched: job.to - job.from, failures };
}

if (!isMainThread && workerData?.ringEscape3Search) {
  parentPort?.postMessage(runRange(workerData.job as WorkerIn));
}

export async function searchSeeds(job: SearchJob, onProgress?: (done: number, total: number, found: number) => void): Promise<SearchResult> {
  const rules: SearchRules = { ...DEFAULT_RULES, ...job.rules };
  const workers = Math.max(1, Math.min(job.workers ?? Math.max(1, availableParallelism() - 2), 32));
  const t0 = Date.now();
  const chunk = Math.max(200, Math.ceil(job.count / (workers * 8)));
  const ranges: [number, number][] = [];
  for (let a = job.from; a < job.from + job.count; a += chunk) ranges.push([a, Math.min(job.from + job.count, a + chunk)]);
  const found: Found[] = [];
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
            workerData: { ringEscape3Search: true, job: { field: job.field, cues: job.cues, rules, from, to } satisfies WorkerIn },
            execArgv: ["--import", "tsx"],
          });
          w.once("message", (m: WorkerOut) => res(m));
          w.once("error", rej);
          w.once("exit", (code) => code !== 0 && rej(new Error(`search worker exited with ${code}`)));
        });
        found.push(...out.found);
        searched += out.searched;
        for (const [k, v] of Object.entries(out.failures)) failures[k] = (failures[k] ?? 0) + v;
        onProgress?.(searched, job.count, found.length);
      }
    }),
  );
  found.sort((a, b) => b.s.score - a.s.score || a.seed - b.seed);
  return { found, searched, seconds: (Date.now() - t0) / 1000, failures };
}

export function describeFound({ seed, s }: Found): string {
  return (
    `seed ${seed}: score ${s.score.toFixed(3)}; final run ${s.final.count} rings ${s.final.start.toFixed(2)}-${s.final.end.toFixed(2)} s ` +
    `(longest pause ${s.finalMaxGap.toFixed(2)} s), final escape ${(s.hitError * 1000).toFixed(0)} ms from the resolution; ` +
    `${s.earlyEscapes} escapes in ${s.earlyRuns} runs before it, ${s.bounces} bounces, ${s.nearMisses} near misses, ${s.ringsLeft} rings left`
  );
}

const isMain = isMainThread && Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const job = JSON.parse(readFileSync(process.argv[2], "utf8")) as SearchJob;
  const r = await searchSeeds(job, (d, t, f) => process.stderr.write(`\r${d}/${t} seeds, ${f} pass`));
  process.stderr.write("\n");
  console.log(`${r.searched} seeds in ${r.seconds.toFixed(1)} s, ${r.found.length} pass every rule`);
  const fails = Object.entries(r.failures).sort((a, b) => b[1] - a[1]);
  for (const [k, v] of fails.slice(0, 8)) console.log(`  ${v} x ${k}`);
  for (const f of r.found.slice(0, 12)) console.log(describeFound(f));
  if (process.argv[3]) (await import("node:fs")).writeFileSync(process.argv[3], JSON.stringify(r.found.slice(0, 60), null, 1));
}
